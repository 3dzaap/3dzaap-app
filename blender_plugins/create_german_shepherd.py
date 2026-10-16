import bpy
import math

# 1. Limpa coleção anterior ou cria nova
collection_name = "Cao_Dando_Tchau"
if collection_name in bpy.data.collections:
    col = bpy.data.collections[collection_name]
    for obj in list(col.objects):
        bpy.data.objects.remove(obj, do_unlink=True)
else:
    col = bpy.data.collections.new(collection_name)
    bpy.context.scene.collection.children.link(col)

created_parts = []

def add_part(mesh_type, location, scale, rotation=(0, 0, 0), name="part"):
    if mesh_type == 'sphere':
        bpy.ops.mesh.primitive_uv_sphere_add(segments=32, ring_count=20, radius=1.0, location=location)
    elif mesh_type == 'cylinder':
        bpy.ops.mesh.primitive_cylinder_add(vertices=32, radius=1.0, depth=2.0, location=location)
    elif mesh_type == 'cone':
        bpy.ops.mesh.primitive_cone_add(vertices=32, radius1=1.0, depth=2.0, location=location)
    elif mesh_type == 'cube':
        bpy.ops.mesh.primitive_cube_add(size=2.0, location=location)
    
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = scale
    obj.rotation_euler = rotation
    
    # Organiza na coleção
    for c in list(obj.users_collection):
        if c != col:
            c.objects.unlink(obj)
    if obj.name not in col.objects:
        col.objects.link(obj)
        
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    created_parts.append(obj)
    return obj

print("[Pastor Alemão 3D] Modelando anatomia realista...")

# --- 1. TORSO E DORSO ATLÉTICO (Postura ereta e elegante do Pastor Alemão) ---
# Peito profundo e musculoso
chest = add_part('sphere', location=(0, -0.4, 2.5), scale=(1.25, 1.45, 1.35), rotation=(math.radians(20), 0, 0), name="Chest_GS")
# Cintura / abdômen esguio e atlético
abdomen = add_part('sphere', location=(0, 0.2, 1.5), scale=(1.1, 1.15, 1.3), rotation=(math.radians(-10), 0, 0), name="Abdomen_GS")
# Pescoço forte, musculoso e arqueado projetado para cima e à frente
neck = add_part('cylinder', location=(0, -0.55, 3.4), scale=(0.85, 0.95, 1.0), rotation=(math.radians(25), 0, 0), name="Neck_GS")

# --- 2. CABEÇA EM CUNHA CARACTERÍSTICA DO PASTOR ALEMÃO ---
# Crânio nobre, forte, levemente alongado
cranium = add_part('sphere', location=(0, -0.75, 4.3), scale=(1.05, 1.25, 0.95), rotation=(math.radians(10), 0, 0), name="Cranium_GS")

# "Stop" frontal (transição suave da testa para a cana do focinho)
stop_brow = add_part('sphere', location=(0, -1.3, 4.35), scale=(0.7, 0.6, 0.4), name="Stop_Brow_GS")

# Focinho comprido, reto e robusto (em cunha)
muzzle_bridge = add_part('cube', location=(0, -1.8, 4.05), scale=(0.42, 0.8, 0.38), rotation=(math.radians(12), 0, 0), name="Muzzle_Bridge_GS")
muzzle_base = add_part('sphere', location=(0, -1.75, 3.9), scale=(0.58, 0.8, 0.48), rotation=(math.radians(8), 0, 0), name="Muzzle_Base_GS")

# Queixo e mandíbula forte
chin = add_part('cylinder', location=(0, -1.7, 3.65), scale=(0.42, 0.65, 0.3), rotation=(math.radians(85), 0, 0), name="Chin_GS")

# Trufa / Nariz preto clássico bem definido
nose = add_part('cube', location=(0, -2.55, 4.0), scale=(0.28, 0.22, 0.22), rotation=(math.radians(15), 0, 0), name="Nose_GS")

# Olhos amendoados expressivos com corte oblíquo
eye_l = add_part('sphere', location=(-0.58, -1.35, 4.4), scale=(0.18, 0.22, 0.16), rotation=(math.radians(10), math.radians(-15), math.radians(20)), name="Eye_L_GS")
eye_r = add_part('sphere', location=(0.58, -1.35, 4.4), scale=(0.18, 0.22, 0.16), rotation=(math.radians(10), math.radians(15), math.radians(-20)), name="Eye_R_GS")

# --- 3. ORELHAS ERETAS TRIANGULARES TÍPICAS (Assinatura do Pastor Alemão) ---
# Orelha Esquerda: Grande, ereta, voltada para frente, pontuda
ear_l_base = add_part('cone', location=(-0.75, -0.65, 5.4), scale=(0.45, 0.22, 1.1), rotation=(math.radians(12), math.radians(-14), math.radians(8)), name="Ear_L_Base")
ear_l_shell = add_part('sphere', location=(-0.72, -0.62, 5.2), scale=(0.35, 0.2, 0.9), rotation=(math.radians(12), math.radians(-14), math.radians(8)), name="Ear_L_Shell")

# Orelha Direita: Grande, ereta, voltada para frente, pontuda
ear_r_base = add_part('cone', location=(0.75, -0.65, 5.4), scale=(0.45, 0.22, 1.1), rotation=(math.radians(12), math.radians(14), math.radians(-8)), name="Ear_R_Base")
ear_r_shell = add_part('sphere', location=(0.72, -0.62, 5.2), scale=(0.35, 0.2, 0.9), rotation=(math.radians(12), math.radians(14), math.radians(-8)), name="Ear_R_Shell")

# --- 4. TRASEIRA E COXAS MUSCULOSAS (Angulação típica sentada com firmeza) ---
thigh_l = add_part('sphere', location=(-1.25, 0.25, 1.1), scale=(0.75, 1.15, 0.85), rotation=(math.radians(-25), math.radians(15), 0), name="Thigh_L_GS")
thigh_r = add_part('sphere', location=(1.25, 0.25, 1.1), scale=(0.75, 1.15, 0.85), rotation=(math.radians(-25), math.radians(-15), 0), name="Thigh_R_GS")

# Jarrete e patas traseiras compactas com garras/almofadas no chão
hock_l = add_part('cylinder', location=(-1.2, -0.5, 0.5), scale=(0.38, 0.5, 0.45), rotation=(math.radians(35), math.radians(10), 0), name="Hock_L_GS")
hock_r = add_part('cylinder', location=(1.2, -0.5, 0.5), scale=(0.38, 0.5, 0.45), rotation=(math.radians(35), math.radians(-10), 0), name="Hock_R_GS")

paw_back_l = add_part('sphere', location=(-1.2, -0.9, 0.32), scale=(0.45, 0.65, 0.32), name="Paw_Back_L_GS")
paw_back_r = add_part('sphere', location=(1.2, -0.9, 0.32), scale=(0.45, 0.65, 0.32), name="Paw_Back_R_GS")

# --- 5. PATA DIANTEIRA DIREITA (Porte elegante, firme e aprumada no solo) ---
shoulder_r = add_part('sphere', location=(0.85, -0.6, 2.4), scale=(0.45, 0.45, 0.6), rotation=(math.radians(10), 0, 0), name="Shoulder_R_GS")
foreleg_r = add_part('cylinder', location=(0.75, -0.9, 1.25), scale=(0.32, 0.32, 1.0), rotation=(math.radians(5), math.radians(-3), 0), name="Foreleg_R_GS")
pastern_r = add_part('cylinder', location=(0.75, -1.05, 0.5), scale=(0.28, 0.28, 0.35), rotation=(math.radians(15), 0, 0), name="Pastern_R_GS")
paw_front_r = add_part('sphere', location=(0.75, -1.25, 0.32), scale=(0.45, 0.58, 0.32), name="Paw_Front_R_GS")

# --- 6. PATA DIANTEIRA ESQUERDA (LEVANTADA NO ALTO DANDO TCHAU!) ---
# Ombro esquerdo elevado na altura do peito
shoulder_l = add_part('sphere', location=(-0.85, -0.6, 2.4), scale=(0.48, 0.48, 0.6), rotation=(math.radians(-20), math.radians(-20), 0), name="Shoulder_L_GS")

# Braço projetado para a esquerda e para cima
upper_arm_l = add_part('cylinder', location=(-1.15, -0.7, 2.95), scale=(0.3, 0.3, 0.7), rotation=(math.radians(-35), math.radians(-55), math.radians(25)), name="Upper_Arm_L_GS")

# Antebraço flexionado acenando com dinamismo
forearm_l = add_part('cylinder', location=(-1.65, -0.95, 3.65), scale=(0.28, 0.28, 0.65), rotation=(math.radians(15), math.radians(-25), math.radians(45)), name="Forearm_L_GS")

# Carpo / Pulso flexionado
wrist_l = add_part('sphere', location=(-1.95, -1.05, 4.2), scale=(0.32, 0.32, 0.32), name="Wrist_L_GS")

# Pata espalmada voltada para frente acenando
paw_waving_l = add_part('sphere', location=(-2.1, -1.1, 4.45), scale=(0.45, 0.32, 0.52), rotation=(math.radians(-10), math.radians(35), math.radians(25)), name="Paw_Waving_L_GS")

# Dedos fortes e arqueados com almofada nítida
digit1 = add_part('sphere', location=(-1.95, -1.22, 4.85), scale=(0.15, 0.15, 0.2), name="Digit1_GS")
digit2 = add_part('sphere', location=(-2.2, -1.22, 4.8), scale=(0.16, 0.16, 0.22), name="Digit2_GS")
digit3 = add_part('sphere', location=(-2.42, -1.18, 4.6), scale=(0.15, 0.15, 0.2), name="Digit3_GS")
pad_palm = add_part('sphere', location=(-2.1, -1.25, 4.35), scale=(0.28, 0.15, 0.3), name="Pad_Palm_GS")

# --- 7. CAUDA EM SABRE (Farta, espessa e descansando ao redor da base) ---
tail_seg1 = add_part('cylinder', location=(0, 1.15, 1.0), scale=(0.32, 0.32, 0.6), rotation=(math.radians(-55), 0, 0), name="Tail_Seg1_GS")
tail_seg2 = add_part('cylinder', location=(0.2, 1.7, 0.65), scale=(0.28, 0.28, 0.6), rotation=(math.radians(-75), math.radians(20), math.radians(15)), name="Tail_Seg2_GS")
tail_tip = add_part('sphere', location=(0.55, 1.9, 0.45), scale=(0.32, 0.35, 0.45), rotation=(math.radians(-20), math.radians(30), 0), name="Tail_Tip_GS")

# --- 8. BASE PLANA DE CONTATO (Para 100% de estabilidade na impressão 3D) ---
bed_base = add_part('cube', location=(0, 0, 0.05), scale=(1.6, 1.4, 0.1), name="Print_Bed_Base")

# --- 9. FUSÃO SÓLIDA E REFINAMENTO DE MALHA (Manifold / Watertight) ---
bpy.ops.object.select_all(action='DESELECT')
for p in created_parts:
    p.select_set(True)

bpy.context.view_layer.objects.active = chest
bpy.ops.object.join()

shepherd = bpy.context.active_object
shepherd.name = "Pastor_Alemao_Dando_Tchau"

# Voxel Remesh de alta definição para fundir músculos, orelhas e dedos organicamente
remesh = shepherd.modifiers.new(name="VoxelRemesh", type='REMESH')
remesh.mode = 'VOXEL'
remesh.voxel_size = 0.045  # Resolução excelente com contornos nítidos
bpy.ops.object.modifier_apply(modifier=remesh.name)

# Smooth shading para realçar a curvatura biológica
bpy.ops.object.shade_smooth()

# Nivelamento milimétrico da base para Z = 0
min_z = min([v.co.z for v in shepherd.data.vertices])
shepherd.location.z -= min_z
bpy.ops.object.transform_apply(location=True, rotation=False, scale=False)

# Escala padrão de mesa para impressão 3D (100mm de altura)
dim_z = shepherd.dimensions.z
scale_factor = 0.100 / dim_z if dim_z > 0 else 1.0  # 100 mm = 0.1m
shepherd.scale = (scale_factor, scale_factor, scale_factor)
bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)

# Dimensões finais em milímetros
final_dims = shepherd.dimensions
w_mm = final_dims.x * 1000
d_mm = final_dims.y * 1000
h_mm = final_dims.z * 1000
print(f"[Pastor Alemão 3D] Dimensões configuradas para impressão: {w_mm:.1f}mm (L) x {d_mm:.1f}mm (P) x {h_mm:.1f}mm (A)")

# --- 10. MATERIAL REALISTA DE PASTOR ALEMÃO (Cores clássicas: Manto Preto e Tan/Canela) ---
mat = bpy.data.materials.new(name="Mat_Pastor_Alemao")
mat.use_nodes = True
nodes = mat.node_tree.nodes
links = mat.node_tree.links
nodes.clear()

output_node = nodes.new(type='ShaderNodeOutputMaterial')
bsdf = nodes.new(type='ShaderNodeBsdfPrincipled')
bsdf.location = (200, 0)
output_node.location = (500, 0)
links.new(bsdf.outputs['BSDF'], output_node.inputs['Surface'])

# Gradiente de máscara e manto característico do Pastor Alemão
tex_coord = nodes.new(type='ShaderNodeTexCoord')
tex_coord.location = (-600, 0)
mapping = nodes.new(type='ShaderNodeMapping')
mapping.location = (-400, 0)
links.new(tex_coord.outputs['Object'], mapping.inputs['Vector'])

sep_xyz = nodes.new(type='ShaderNodeSeparateXYZ')
sep_xyz.location = (-250, 0)
links.new(mapping.outputs['Vector'], sep_xyz.inputs['Vector'])

color_ramp = nodes.new(type='ShaderNodeValToRGB')
color_ramp.location = (-50, 0)
color_ramp.color_ramp.elements[0].position = 0.35
color_ramp.color_ramp.elements[0].color = (0.68, 0.42, 0.22, 1.0) # Dourado Tan/Canela
color_ramp.color_ramp.elements[1].position = 0.70
color_ramp.color_ramp.elements[1].color = (0.08, 0.07, 0.06, 1.0) # Preto carvão manto/máscara

links.new(sep_xyz.outputs['Z'], color_ramp.inputs['Fac'])
links.new(color_ramp.outputs['Color'], bsdf.inputs['Base Color'])
bsdf.inputs['Roughness'].default_value = 0.6

shepherd.data.materials.append(mat)

# --- 11. EXPORTAÇÃO STL ---
import os
output_stl = os.path.expanduser("~/Documents/Breno/repo/3dzaap-app/pastor_alemao_dando_tchau.stl")
try:
    if hasattr(bpy.ops.wm, "stl_export"):
        bpy.ops.wm.stl_export(filepath=output_stl, export_selected_objects=True)
    elif hasattr(bpy.ops.export_mesh, "stl"):
        bpy.ops.export_mesh.stl(filepath=output_stl, use_selection=True)
    print(f"STL do Pastor Alemão exportado com sucesso: {output_stl}")
except Exception as e:
    print(f"Aviso ao exportar STL: {e}")

print("Concluído! Pastor Alemão renderizado e pronto para fatiamento/impressão 3D.")
