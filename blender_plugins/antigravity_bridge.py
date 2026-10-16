bl_info = {
    "name": "Antigravity Blender Bridge",
    "author": "Antigravity",
    "version": (1, 0, 0),
    "blender": (4, 0, 0),
    "location": "View3D > Sidebar > Antigravity",
    "description": "Conexão em tempo real para modelagem automatizada e precisa via Antigravity",
    "category": "3D View",
}

import bpy
import socket
import json
import sys
import io
import traceback

PORT = 9876
HOST = '127.0.0.1'

bridge_state = {
    "running": False,
    "socket": None,
    "last_status": "Aguardando inicialização...",
    "commands_count": 0
}

def poll_bridge_socket():
    if not bridge_state["running"] or bridge_state["socket"] is None:
        return None

    sock = bridge_state["socket"]
    try:
        client, addr = sock.accept()
    except BlockingIOError:
        return 0.05
    except Exception as e:
        bridge_state["last_status"] = f"Erro socket: {e}"
        return 0.05

    client.settimeout(10.0)
    try:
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

        old_stdout = sys.stdout
        old_stderr = sys.stderr
        redirected_output = io.StringIO()
        sys.stdout = redirected_output
        sys.stderr = redirected_output

        exec_success = True
        err_msg = ""
        try:
            exec_namespace = {
                "bpy": bpy,
                "context": bpy.context,
                "data": bpy.data,
                "ops": bpy.ops
            }
            exec(code, exec_namespace)
            bridge_state["commands_count"] += 1
            bridge_state["last_status"] = "Último comando executado com sucesso!"
        except Exception:
            exec_success = False
            err_msg = traceback.format_exc()
            bridge_state["last_status"] = f"Erro no comando: {err_msg.splitlines()[-1]}"
        finally:
            sys.stdout = old_stdout
            sys.stderr = old_stderr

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
        bridge_state["last_status"] = f"Erro no processamento: {e}"
    finally:
        try:
            client.close()
        except Exception:
            pass

    return 0.05

def start_server():
    if bridge_state["running"]:
        return True, "Servidor já está rodando."
    try:
        sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        sock.bind((HOST, PORT))
        sock.listen(5)
        sock.setblocking(False)

        bridge_state["socket"] = sock
        bridge_state["running"] = True
        bridge_state["last_status"] = f"Servidor rodando em {HOST}:{PORT}"

        if not bpy.app.timers.is_registered(poll_bridge_socket):
            bpy.app.timers.register(poll_bridge_socket, persistent=True)
        return True, "Servidor iniciado!"
    except Exception as e:
        bridge_state["last_status"] = f"Falha ao iniciar: {e}"
        return False, str(e)

def stop_server():
    bridge_state["running"] = False
    if bridge_state["socket"]:
        try:
            bridge_state["socket"].close()
        except Exception:
            pass
        bridge_state["socket"] = None
    if bpy.app.timers.is_registered(poll_bridge_socket):
        bpy.app.timers.unregister(poll_bridge_socket)
    bridge_state["last_status"] = "Servidor parado."
    return True

class ANTIGRAVITY_OT_start_bridge(bpy.types.Operator):
    bl_idname = "antigravity.start_bridge"
    bl_label = "Conectar Antigravity"
    bl_description = "Inicia o servidor bridge para receber comandos em tempo real"

    def execute(self, context):
        success, msg = start_server()
        if success:
            self.report({'INFO'}, msg)
        else:
            self.report({'ERROR'}, msg)
        return {'FINISHED'}

class ANTIGRAVITY_OT_stop_bridge(bpy.types.Operator):
    bl_idname = "antigravity.stop_bridge"
    bl_label = "Desconectar"
    bl_description = "Para o servidor bridge do Antigravity"

    def execute(self, context):
        stop_server()
        self.report({'INFO'}, "Servidor desconectado.")
        return {'FINISHED'}

class ANTIGRAVITY_PT_sidebar_panel(bpy.types.Panel):
    bl_label = "Antigravity Bridge"
    bl_idname = "ANTIGRAVITY_PT_sidebar_panel"
    bl_space_type = 'VIEW_3D'
    bl_region_type = 'UI'
    bl_category = 'Antigravity'

    def draw(self, context):
        layout = self.layout
        box = layout.box()

        if bridge_state["running"]:
            box.label(text="🟢 Status: Conectado", icon='CHECKMARK')
            box.label(text=f"Porta: {PORT} (127.0.0.1)")
            box.label(text=f"Comandos recebidos: {bridge_state['commands_count']}")
            layout.operator("antigravity.stop_bridge", icon='CANCEL')
        else:
            box.label(text="🔴 Status: Parado", icon='ERROR')
            layout.operator("antigravity.start_bridge", icon='PLAY')

        status_box = layout.box()
        status_box.label(text="Último status:")
        status_box.label(text=bridge_state["last_status"][:40])

classes = (
    ANTIGRAVITY_OT_start_bridge,
    ANTIGRAVITY_OT_stop_bridge,
    ANTIGRAVITY_PT_sidebar_panel,
)

def register():
    for cls in classes:
        bpy.utils.register_class(cls)
    # Inicia automaticamente ao habilitar o addon
    start_server()

def unregister():
    stop_server()
    for cls in reversed(classes):
        bpy.utils.unregister_class(cls)

if __name__ == "__main__":
    register()
