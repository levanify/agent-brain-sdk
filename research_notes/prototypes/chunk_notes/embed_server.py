"""A small embedding server for tests: speaks like OpenAI, on port 4800, runs on the CPU. Needs torch and transformers. The first start fetches the model."""
import json, sys, threading, torch
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from transformers import AutoModel, AutoTokenizer
NAME='BAAI/bge-small-en-v1.5'
tok=AutoTokenizer.from_pretrained(NAME); model=AutoModel.from_pretrained(NAME).eval(); torch.set_num_threads(3); lock=threading.Lock()
class H(BaseHTTPRequestHandler):
    def log_message(self,*a): pass
    def do_POST(self):
        q=json.loads(self.rfile.read(int(self.headers['content-length']))); texts=q['input'] if isinstance(q['input'],list) else [q['input']]
        out=[None]*len(texts); order=sorted(range(len(texts)),key=lambda i:len(texts[i]))
        with lock, torch.inference_mode():
            for i in range(0,len(order),16):
                ids=order[i:i+16]; b=tok([texts[j] for j in ids],padding=True,truncation=True,max_length=512,return_tensors='pt')
                v=torch.nn.functional.normalize(model(**b).last_hidden_state[:,0],dim=1)
                for j,x in zip(ids,v.tolist()): out[j]=[round(y,6) for y in x]
        body=json.dumps({'data':[{'index':i,'embedding':v} for i,v in enumerate(out)],'usage':{}}).encode()
        self.send_response(200); self.send_header('content-type','application/json'); self.send_header('content-length',str(len(body))); self.end_headers(); self.wfile.write(body)
print('ready',flush=True); ThreadingHTTPServer(('127.0.0.1',4800),H).serve_forever()
