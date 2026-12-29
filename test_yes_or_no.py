import concurrent.futures
import json
import os
import tempfile
import threading
import unittest
import urllib.error
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from unittest.mock import patch
import agent
import web

class Fake(BaseHTTPRequestHandler):
    posts = []
    status = 201
    def log_message(self, *args): pass
    def do_GET(self):
        data = json.dumps({'hits':[{'title':'A useful item','url':'https://example.com/item','points':5},{'title':'Another item','url':'https://example.com/other'}]}).encode()
        self.send_response(200); self.end_headers(); self.wfile.write(data)
    def do_POST(self):
        data = json.loads(self.rfile.read(int(self.headers['Content-Length'])))
        self.posts.append(data)
        self.send_response(self.status); self.end_headers()
        self.wfile.write(json.dumps({'html_url':'https://github.com/a/b/issues/1','number':1}).encode())

def serve(handler):
    server = ThreadingHTTPServer(('127.0.0.1',0), handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return server

class Tests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        root = Path(self.tmp.name)
        self.server = serve(Fake)
        self.desk = serve(web.Desk)
        self.public = serve(web.Public)
        self.addCleanup(self.tmp.cleanup)
        for server in (self.server,self.desk,self.public):
            self.addCleanup(server.server_close); self.addCleanup(server.shutdown)
        Fake.posts = []; Fake.status = 201
        self.url = 'http://127.0.0.1:' + str(self.server.server_port)
        self.cfg = root / 'config.json'
        self.cfg.write_text(json.dumps({'about_me':'Developer','sources':[{'name':'News','kind':'hn','url':self.url}],'code_repo':'a/b','inbox_repo':'a/c','model':'sonnet'}))
        self.log = root / 'prompt'
        self.model = root / 'model.py'
        self.model.write_text('import sys,json,os\nprompt=sys.stdin.read()\nopen(os.environ["TEST_PROMPT"],"w").write(prompt)\nprint(json.dumps({"structured_output":{"pick":int(os.environ.get("TEST_PICK","0")),"why":"For you.","issue_title":"Try @someone repo/name#12","issue_body":"See https://github.com/a/b"}}))\n')
        self.env = patch.dict(os.environ, {'YES_OR_NO_DB':str(root/'db'), 'YES_OR_NO_GATEWAY':self.url, 'YES_OR_NO_MODEL_CMD':'python3 '+str(self.model), 'TEST_PROMPT':str(self.log)})
        self.env.start(); self.addCleanup(self.env.stop)
        self.config = patch.object(agent, 'CONFIG', self.cfg); self.config.start(); self.addCleanup(self.config.stop)
        agent.init()

    def req(self, server, path, body=None, headers=None, method=None):
        url = 'http://127.0.0.1:%s%s' % (server.server_port,path)
        req = urllib.request.Request(url, data=None if body is None else json.dumps(body).encode(), headers=headers or {}, method=method)
        try:
            with urllib.request.urlopen(req) as r: return r.status, json.loads(r.read())
        except urllib.error.HTTPError as e: return e.code, json.loads(e.read())

    def headers(self): return {'Origin':'http://127.0.0.1:%s' % self.desk.server_port,'Content-Type':'application/json'}
    def decision(self, draft, choice='yes', comment=''):
        return {'id':draft['id'],'choice':choice,'issue_title':draft['issue_title'],'issue_body':draft['issue_body'],'comment':comment}

    def test_quiet(self):
        value = '@someone owner/repo#12 https://github.com/x/y'
        result = '@\u200bsomeone owner/repo#\u200b12 https://redirect.github.com/x/y'
        self.assertEqual(agent.quiet(value), result)
        self.assertEqual(agent.quiet(result), result)

    def test_journey_and_exact_post(self):
        agent.look(); draft = agent.state(True)['waiting']
        status, state = self.req(self.desk,'/decide',self.decision(draft),self.headers())
        self.assertEqual(status,200)
        self.assertEqual(Fake.posts,[{'title':draft['issue_title'],'body':draft['issue_body']}])
        self.assertEqual(state['history'][0]['choice'],'yes')
        self.assertEqual(state['history'][0]['result_url'],'https://github.com/a/b/issues/1')

    def test_no_and_feedback(self):
        agent.look(); draft=agent.state(True)['waiting']
        self.assertEqual(self.req(self.desk,'/decide',self.decision(draft,'no','too theoretical'),self.headers())[0],200)
        agent.look()
        self.assertIn('too theoretical',self.log.read_text())
        self.assertEqual(Fake.posts,[])

    def test_concurrent_yes(self):
        agent.look(); draft=agent.state(True)['waiting']; decision=self.decision(draft)
        with concurrent.futures.ThreadPoolExecutor(2) as pool:
            statuses=list(pool.map(lambda _:self.req(self.desk,'/decide',decision,self.headers())[0],range(2)))
        self.assertEqual(sorted(statuses),[200,409]); self.assertEqual(len(Fake.posts),1)

    def test_finds_the_connector_as_sprites_lists_it(self):
        listed={'connections':[{'provider':'custom_api','provider_account_name':'other','gateway_base_url':'http://gw/other'},
                               {'provider':'custom_api','provider_account_name':'yes-or-no-github','gateway_base_url':'http://gw/mine'}]}
        with patch.dict(os.environ), patch.object(agent,'request',return_value=(200,json.dumps(listed))):
            os.environ.pop('YES_OR_NO_GATEWAY',None)
            self.assertEqual(agent.gateway(),'http://gw/mine')

    def test_gateway_refusal(self):
        agent.look(); Fake.status=403
        status, _ = self.req(self.desk,'/decide',self.decision(agent.state(True)['waiting']),self.headers())
        self.assertEqual(status,502); self.assertIn('refused', agent.state(True)['waiting']['error'])

    def test_errors_say_whether_an_issue_may_exist(self):
        agent.look(); Fake.status=502
        self.req(self.desk,'/decide',self.decision(agent.state(True)['waiting']),self.headers())
        self.assertEqual(agent.state(True)['waiting']['error'], agent.UNCERTAIN)
        with patch.dict(os.environ, {'YES_OR_NO_GATEWAY':''}), patch.object(agent, 'request', side_effect=OSError):
            self.req(self.desk,'/decide',self.decision(agent.state(True)['waiting']),self.headers())
        self.assertIn('Nothing was sent', agent.state(True)['waiting']['error'])

    def test_model_failure_is_readable(self):
        with patch.dict(os.environ, {'YES_OR_NO_MODEL_CMD':'false'}):
            with self.assertRaises(ValueError): agent.look()
        self.assertIn('signed in', agent.state(True)['last_look']['error'])

    def test_public_and_desk_guards(self):
        agent.look(); draft=agent.state(True)['waiting']
        agent.decide(**self.decision(draft,'no','secret comment'))
        self.assertEqual(self.req(self.public,'/state.json',{},method='POST')[0],405)
        self.assertEqual(self.req(self.public,'/static/desk.html')[0],404)
        self.assertEqual(self.req(self.public,'/static/../desk.html')[0],404)
        _, state=self.req(self.public,'/state.json')
        self.assertNotIn('secret comment',json.dumps(state)); self.assertNotIn('error',json.dumps(state))
        self.assertEqual(self.req(self.desk,'/look',{}, {'Content-Type':'application/json'})[0],403)
        self.assertEqual(self.req(self.desk,'/look',{}, {'Origin':'http://foreign','Content-Type':'application/json'})[0],403)
        self.assertEqual(self.req(self.desk,'/state.json',headers={'x-sprite-public-internet':'true'})[0],403)

    def test_waiting_prevents_second_model(self):
        agent.look(); self.log.unlink()
        self.assertEqual(self.req(self.desk,'/look',{},self.headers())[0],409)
        self.assertFalse(self.log.exists())

    def test_invalid_selection(self):
        with patch.dict(os.environ, {'TEST_PICK':'999'}):
            with self.assertRaises(ValueError): agent.look()
        state=agent.state(True)
        self.assertIsNone(state['waiting']); self.assertIsNotNone(state['last_look']['error'])

if __name__ == '__main__': unittest.main()
