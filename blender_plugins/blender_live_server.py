"""
Blender Live Bridge Server
Execute este script na aba 'Scripting' do Blender (clique em 'Run Script').
Ele inicia um servidor local seguro que permite ao assistente enviar comandos
de modelagem e manipulação em tempo real para o Blender aberto.
"""

import bpy
import socket
import json
import sys
import io
import traceback

PORT = 9876
HOST = '127.0.0.1'

# Armazena referência global do socket para não duplicar se rodar de novo
if "_bridge_server_socket" in globals() and globals()["_bridge_server_socket"]:
    try:
        globals()["_bridge_server_socket"].close()
        print("[Bridge] Socket anterior fechado.")
    except Exception:
        pass

server_sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
server_sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
server_sock.bind((HOST, PORT))
server_sock.listen(5)
server_sock.setblocking(False)

globals()["_bridge_server_socket"] = server_sock
print(f"[Bridge] Servidor ativo em {HOST}:{PORT}. Aguardando comandos...")

def poll_bridge_socket():
    # Se o socket foi fechado externamente, encerra o timer
    if globals().get("_bridge_server_socket") is None:
        return None

    try:
        client, addr = server_sock.accept()
    except BlockingIOError:
        return 0.05  # Nenhum cliente conectou, checa de novo em 50ms
    except Exception as e:
        print(f"[Bridge] Erro ao aceitar conexão: {e}")
        return 0.05

    client.settimeout(5.0)
    try:
        # Lê os dados (tamanho de 4 bytes ou lê até fechar conexão)
        data = bytearray()
        while True:
            chunk = client.recv(4096)
            if not chunk:
                break
            data.extend(chunk)

        payload_str = data.decode('utf-8')
        if not payload_str.strip():
            client.close()
            return 0.05

        payload = json.loads(payload_str)
        code = payload.get("code", "")

        # Redireciona stdout e stderr para capturar saída
        old_stdout = sys.stdout
        old_stderr = sys.stderr
        redirected_output = io.StringIO()
        sys.stdout = redirected_output
        sys.stderr = redirected_output

        exec_success = True
        err_msg = ""
        try:
            # Executa no contexto global do Blender
            exec_namespace = {
                "bpy": bpy,
                "context": bpy.context,
                "data": bpy.data,
                "ops": bpy.ops
            }
            exec(code, exec_namespace)
        except Exception:
            exec_success = False
            err_msg = traceback.format_exc()
        finally:
            sys.stdout = old_stdout
            sys.stderr = old_stderr

        # Força atualização visual da 3D Viewport
        for window in bpy.context.window_manager.windows:
            for area in window.screen.areas:
                if area.type == 'VIEW_3D':
                    area.tag_redraw()

        response = {
            "success": exec_success,
            "output": redirected_output.getvalue(),
            "error": err_msg
        }

        client.sendall(json.dumps(response).encode('utf-8'))
    except Exception as e:
        print(f"[Bridge] Erro no processamento: {e}")
    finally:
        try:
            client.close()
        except Exception:
            pass

    return 0.05  # Roda a cada 50ms

# Remove timer anterior se existir
if bpy.app.timers.is_registered(poll_bridge_socket):
    bpy.app.timers.unregister(poll_bridge_socket)

bpy.app.timers.register(poll_bridge_socket, persistent=True)
print("[Bridge] Timer registrado com sucesso no Blender!")
