import bpy
import math

# 1. Limpa objetos anteriores com o nome de cão ou seleciona nova coleção
collection_name = "Cao_Dando_Tchau"
if collection_name in bpy.data.collections:
    col = bpy.data.collections[collection_name]
    for obj in list(col.objects):
        bpy.data.objects.remove(obj, do_unlink=True)
else:
    col = bpy.data.collections.new(collection_name)
    bpy.context.scene.collection.children.link(col)

# Função auxiliar para criar partes
created_parts = []

def add_part(mesh_type, location, scale, rotation=(0, 0, 0), name="part"):
    if mesh_type == 'sphere':
        bpy.ops.mesh.primitive_uv_sphere_add(segments=32, ring_count=16, radius=1.0, location=location)
    elif mesh_type == 'cylinder':
        bpy.ops.mesh.primitive_cylinder_add(vertices=32, radius=1.0, depth=2.0, location=location)
    elif mesh_type == 'cube':
        bpy.ops.mesh.primitive_cube_add(size=2.0, location=location)
    
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = scale
    obj.rotation_euler = rotation
    
    # Move para a coleção
    for c in list(obj.users_collection):
        if c != col:
            c.objects.unlink(obj)
    if obj.name not in col.objects:
        col.objects.link(obj)
    
    # Aplica rotação e escala para geometria pura
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    created_parts.append(obj)
    return obj

print("[Cão 3D] Criando partes anatômicas...")

# --- 1. CORPO (Tronco e barriga sentado) ---
# Base ligeiramente mais larga para dar estabilidade de impressão
torso = add_part('sphere', location=(0, 0, 1.4), scale=(1.2, 1.1, 1.3), name="Torso")
chest = add_part('sphere', location=(0, -0.2, 2.3), scale=(1.05, 0.95, 1.1), rotation=(math.radians(15), 0, 0), name="Chest")

# --- 2. CABEÇA ---
head = add_part('sphere', location=(0, -0.3, 3.5), scale=(1.2, 1.15, 1.15), name="Head")

# Focinho (Muzzle)
muzzle = add_part('sphere', location=(0, -1.2, 3.3), scale=(0.65, 0.65, 0.5), name="Muzzle")
# Trufa / Nariz (Nose)
nose = add_part('sphere', location=(0, -1.75, 3.5), scale=(0.22, 0.18, 0.18), name="Nose")

# Olhos (Eyes)
eye_l = add_part('sphere', location=(-0.45, -1.15, 3.8), scale=(0.18, 0.18, 0.18), name="Eye_L")
eye_r = add_part('sphere', location=(0.45, -1.15, 3.8), scale=(0.18, 0.18, 0.18), name="Eye_R")

# Orelhas caídas fofas (Ears)
ear_l = add_part('sphere', location=(-1.1, -0.3, 3.7), scale=(0.35, 0.6, 0.9), rotation=(math.radians(20), math.radians(-25), math.radians(15)), name="Ear_L")
ear_r = add_part('sphere', location=(1.1, -0.3, 3.7), scale=(0.35, 0.6, 0.9), rotation=(math.radians(20), math.radians(25), math.radians(-15)), name="Ear_R")

# --- 3. PATAS TRASEIRAS (Sentado com coxas arredondadas e patinhas para frente) ---
thigh_l = add_part('sphere', location=(-1.15, 0.3, 1.0), scale=(0.7, 0.9, 0.75), rotation=(math.radians(-15), math.radians(15), 0), name="Thigh_L")
thigh_r = add_part('sphere', location=(1.15, 0.3, 1.0), scale=(0.7, 0.9, 0.75), rotation=(math.radians(-15), math.radians(-15), 0), name="Thigh_R")

paw_back_l = add_part('sphere', location=(-1.1, -0.6, 0.35), scale=(0.45, 0.6, 0.35), name="Paw_Back_L")
paw_back_r = add_part('sphere', location=(1.1, -0.6, 0.35), scale=(0.45, 0.6, 0.35), name="Paw_Back_R")

# --- 4. PATA DIANTEIRA DIREITA (Apoiada no chão / base) ---
leg_front_r = add_part('cylinder', location=(0.65, -0.7, 1.1), scale=(0.32, 0.32, 0.8), rotation=(math.radians(10), math.radians(-5), 0), name="Leg_Front_R")
paw_front_r = add_part('sphere', location=(0.65, -0.9, 0.35), scale=(0.42, 0.55, 0.35), name="Paw_Front_R")

# --- 5. PATA DIANTEIRA ESQUERDA (LEVANTADA DANDO TCHAU!) ---
# Ombro / braço saindo do peito em direção ao alto e à esquerda
arm_l_upper = add_part('cylinder', location=(-0.85, -0.5, 2.4), scale=(0.3, 0.3, 0.65), rotation=(math.radians(-40), math.radians(-50), math.radians(20)), name="Arm_L_Upper")

# Antebraço dobrado para cima acenando
arm_l_forearm = add_part('cylinder', location=(-1.35, -0.7, 3.0), scale=(0.28, 0.28, 0.6), rotation=(math.radians(15), math.radians(-25), math.radians(35)), name="Arm_L_Forearm")

# Patinha esquerda espalmada / acenando com almofadinha voltada para a frente
paw_waving = add_part('sphere', location=(-1.7, -0.75, 3.65), scale=(0.45, 0.35, 0.55), rotation=(math.radians(-15), math.radians(30), math.radians(20)), name="Paw_Waving_L")

# Dedinhos / detalhes da pata acenando
toe1 = add_part('sphere', location=(-1.6, -0.85, 4.05), scale=(0.14, 0.14, 0.16), name="Toe_1")
toe2 = add_part('sphere', location=(-1.8, -0.85, 4.0), scale=(0.14, 0.14, 0.16), name="Toe_2")
toe3 = add_part('sphere', location=(-2.0, -0.82, 3.85), scale=(0.14, 0.14, 0.16), name="Toe_3")

# --- 6. RABINHO (Curvado e animado nas costas) ---
tail_base = add_part('cylinder', location=(0, 1.0, 0.8), scale=(0.2, 0.2, 0.4), rotation=(math.radians(-45), 0, 0), name="Tail_Base")
tail_tip = add_part('sphere', location=(0, 1.45, 1.3), scale=(0.25, 0.25, 0.35), rotation=(math.radians(-30), 0, 0), name="Tail_Tip")

# --- 7. UNIFICAÇÃO PARA MODELO STL (Watertight / Peça Única Sólida) ---
bpy.ops.object.select_all(action='DESELECT')
for p in created_parts:
    p.select_set(True)

bpy.context.view_layer.objects.active = torso
bpy.ops.object.join()

final_dog = bpy.context.active_object
final_dog.name = "Cao_Acenando_Tchau"

# Aplica modificador Remesh Voxel para fundir todos os sólidos em uma malha contínua e sem auto-interseções
remesh = final_dog.modifiers.new(name="VoxelRemesh", type='REMESH')
remesh.mode = 'VOXEL'
remesh.voxel_size = 0.06  # Resolução equilibrada para detalhes suaves
bpy.ops.object.modifier_apply(modifier=remesh.name)

# Smooth shading para acabamento estético bonito
bpy.ops.object.shade_smooth()

# Centraliza o cão com a base plana perfeitamente no nível Z = 0 para impressão 3D
min_z = min([v.co.z for v in final_dog.data.vertices])
final_dog.location.z -= min_z
bpy.ops.object.transform_apply(location=True, rotation=False, scale=False)

# Adiciona um material marrom/dourado amigável para visualização no Blender
mat = bpy.data.materials.new(name="Mat_Cachorrinho")
mat.use_nodes = True
bsdf = mat.node_tree.nodes.get("Principled BSDF")
if bsdf:
    bsdf.inputs['Base Color'].default_value = (0.76, 0.48, 0.25, 1.0) # Tom caramelo
    bsdf.inputs['Roughness'].default_value = 0.4
final_dog.data.materials.append(mat)

# Exporta arquivo STL
import os
output_stl = os.path.expanduser("~/Documents/Breno/repo/3dzaap-app/cao_dando_tchau.stl")
try:
    # Blender 4+ usa wm.stl_export
    if hasattr(bpy.ops.wm, "stl_export"):
        bpy.ops.wm.stl_export(filepath=output_stl, export_selected_objects=True)
    elif hasattr(bpy.ops.export_mesh, "stl"):
        bpy.ops.export_mesh.stl(filepath=output_stl, use_selection=True)
    print(f"STL exportado com sucesso em: {output_stl}")
except Exception as e:
    print(f"Aviso ao exportar STL: {e}")

print("Sucesso! Cão acenando criado e renderizado na viewport.")
