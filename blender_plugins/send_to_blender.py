#!/usr/bin/env python3
"""
Cliente CLI para enviar scripts Python para o Blender aberto via socket.
Uso:
    python3 send_to_blender.py "bpy.ops.mesh.primitive_cube_add(size=2)"
    ou
    python3 send_to_blender.py -f script.py
"""

import socket
import json
import sys
import argparse

PORT = 9876
HOST = '127.0.0.1'

def send_code(code_str):
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        s.settimeout(10.0)
        s.connect((HOST, PORT))
        
        payload = json.dumps({"code": code_str})
        s.sendall(payload.encode('utf-8'))
        s.shutdown(socket.SHUT_WR)
        
        response_data = bytearray()
        while True:
            chunk = s.recv(4096)
            if not chunk:
                break
            response_data.extend(chunk)
            
        s.close()
        
        res = json.loads(response_data.decode('utf-8'))
        if res.get("success"):
            print("OK:")
            if res.get("output"):
                print(res["output"].strip())
            return 0
        else:
            print("ERRO no Blender:", file=sys.stderr)
            print(res.get("error"), file=sys.stderr)
            return 1
            
    except ConnectionRefusedError:
        print(f"ERRO: Não foi possível conectar ao Blender em {HOST}:{PORT}.", file=sys.stderr)
        print("Certifique-se de que o Blender está aberto e que você executou 'blender_live_server.py' nele.", file=sys.stderr)
        return 2
    except Exception as e:
        print(f"ERRO: {e}", file=sys.stderr)
        return 3

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Envia código Python para o Blender em execução.")
    parser.add_argument("code", nargs="?", help="Código Python a executar")
    parser.add_argument("-f", "--file", help="Arquivo contendo o código Python")
    
    args = parser.parse_args()
    
    if args.file:
        with open(args.file, "r", encoding="utf-8") as f:
            code = f.read()
    elif args.code:
        code = args.code
    else:
        # Lê do stdin
        code = sys.stdin.read()
        
    if not code.strip():
        print("Nenhum código fornecido.", file=sys.stderr)
        sys.exit(1)
        
    sys.exit(send_code(code))
