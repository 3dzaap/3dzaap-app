import bpy
import bmesh
import math

col_name = "Cao_Dando_Tchau"
col = bpy.data.collections.get(col_name)
if not col:
    col = bpy.data.collections.new(col_name)
    bpy.context.scene.collection.children.link(col)

# Limpa objetos antigos
for obj in list(col.objects):
    bpy.data.objects.remove(obj, do_unlink=True)

# Cria malha de esqueleto
mesh_data = bpy.data.meshes.new("GSD_Skeleton")
bm = bmesh.new()

# Dicionário de vértices com posições e raios (rx, ry)
skeleton_nodes = [
    # index, pos, (rx, ry)
    ("hip", (0.0, 0.35, 1.1), (0.60, 0.50)),
    ("lumbar", (0.0, 0.15, 1.6), (0.50, 0.45)),
    ("withers", (0.0, -0.15, 2.3), (0.75, 0.65)), # Peito profundo
    ("neck_base", (0.0, -0.40, 2.9), (0.55, 0.60)),
    ("neck_mid", (0.0, -0.60, 3.5), (0.48, 0.50)),
    ("cranium", (0.0, -0.75, 4.1), (0.52, 0.48)),
    ("brow", (0.0, -1.20, 4.0), (0.38, 0.32)),
    ("muzzle_mid", (0.0, -1.65, 3.8), (0.30, 0.26)),
    ("nose", (0.0, -2.05, 3.65), (0.20, 0.18)),
    ("jaw", (0.0, -1.50, 3.45), (0.25, 0.20)),
    
    # Orelhas eretas de pastor alemão
    ("ear_base_l", (-0.45, -0.65, 4.4), (0.28, 0.12)),
    ("ear_mid_l", (-0.65, -0.60, 5.0), (0.22, 0.08)),
    ("ear_tip_l", (-0.80, -0.55, 5.6), (0.08, 0.04)),
    
    ("ear_base_r", (0.45, -0.65, 4.4), (0.28, 0.12)),
    ("ear_mid_r", (0.65, -0.60, 5.0), (0.22, 0.08)),
    ("ear_tip_r", (0.80, -0.55, 5.6), (0.08, 0.04)),
    
    # Perna Traseira Esquerda (sentada)
    ("pelvis_l", (-0.50, 0.35, 1.1), (0.50, 0.45)),
    ("stifle_l", (-1.00, -0.10, 0.8), (0.55, 0.60)), # Coxa forte
    ("hock_l", (-0.95, 0.25, 0.4), (0.35, 0.30)),
    ("paw_rear_l", (-0.95, -0.45, 0.15), (0.38, 0.22)),
    
    # Perna Traseira Direita (sentada)
    ("pelvis_r", (0.50, 0.35, 1.1), (0.50, 0.45)),
    ("stifle_r", (1.00, -0.10, 0.8), (0.55, 0.60)),
    ("hock_r", (0.95, 0.25, 0.4), (0.35, 0.30)),
    ("paw_rear_r", (0.95, -0.45, 0.15), (0.38, 0.22)),
    
    # Pata Dianteira Direita (apoiada reta no chão)
    ("shoulder_r", (0.55, -0.25, 2.2), (0.42, 0.42)),
    ("elbow_r", (0.65, -0.35, 1.5), (0.32, 0.30)),
    ("wrist_r", (0.60, -0.55, 0.6), (0.25, 0.22)),
    ("paw_front_r", (0.60, -0.75, 0.15), (0.35, 0.20)),
    
    # Pata Dianteira Esquerda (LEVANTADA NO ALTO DANDO TCHAU!)
    ("shoulder_l", (-0.55, -0.25, 2.2), (0.45, 0.45)),
    ("elbow_l", (-0.95, -0.30, 2.6), (0.32, 0.30)),
    ("wrist_l", (-1.35, -0.55, 3.3), (0.28, 0.25)),
    ("paw_wave_l", (-1.70, -0.80, 3.9), (0.40, 0.22)),
    ("paw_toe_l", (-1.85, -0.90, 4.3), (0.25, 0.12)),
    
    # Cauda de sabre (longa, pousada elegante)
    ("tail_root", (0.0, 0.65, 0.95), (0.28, 0.28)),
    ("tail_mid", (0.30, 1.10, 0.60), (0.22, 0.22)),
    ("tail_low", (0.60, 1.35, 0.30), (0.18, 0.18)),
    ("tail_tip", (0.90, 1.45, 0.15), (0.12, 0.12)),
]

node_map = {}
for name, pos, radius in skeleton_nodes:
    v = bm.verts.new(pos)
    node_map[name] = (v, radius)

edges = [
    # Coluna e cabeça
    ("hip", "lumbar"),
    ("lumbar", "withers"),
    ("withers", "neck_base"),
    ("neck_base", "neck_mid"),
    ("neck_mid", "cranium"),
    ("cranium", "brow"),
    ("brow", "muzzle_mid"),
    ("muzzle_mid", "nose"),
    ("brow", "jaw"),
    
    # Orelha L
    ("cranium", "ear_base_l"),
    ("ear_base_l", "ear_mid_l"),
    ("ear_mid_l", "ear_tip_l"),
    
    # Orelha R
    ("cranium", "ear_base_r"),
    ("ear_base_r", "ear_mid_r"),
    ("ear_mid_r", "ear_tip_r"),
    
    # Perna Traseira L
    ("hip", "pelvis_l"),
    ("pelvis_l", "stifle_l"),
    ("stifle_l", "hock_l"),
    ("hock_l", "paw_rear_l"),
    
    # Perna Traseira R
    ("hip", "pelvis_r"),
    ("pelvis_r", "stifle_r"),
    ("stifle_r", "hock_r"),
    ("hock_r", "paw_rear_r"),
    
    # Dianteira R
    ("withers", "shoulder_r"),
    ("shoulder_r", "elbow_r"),
    ("elbow_r", "wrist_r"),
    ("wrist_r", "paw_front_r"),
    
    # Dianteira L (Waving)
    ("withers", "shoulder_l"),
    ("shoulder_l", "elbow_l"),
    ("elbow_l", "wrist_l"),
    ("wrist_l", "paw_wave_l"),
    ("paw_wave_l", "paw_toe_l"),
    
    # Cauda
    ("hip", "tail_root"),
    ("tail_root", "tail_mid"),
    ("tail_mid", "tail_low"),
    ("tail_low", "tail_tip"),
]

for n1, n2 in edges:
    bm.edges.new((node_map[n1][0], node_map[n2][0]))

bm.to_mesh(mesh_data)
bm.free()

obj = bpy.data.objects.new("Pastor_Alemao_Realista", mesh_data)
col.objects.link(obj)
bpy.context.view_layer.objects.active = obj
obj.select_set(True)

# Adiciona o modificador Skin
skin_mod = obj.modifiers.new(name="Skin", type='SKIN')

# Aplica os raios anatômicos na camada de dados Skin
skin_layer = obj.data.skin_vertices[''].data
for idx, (name, pos, (rx, ry)) in enumerate(skeleton_nodes):
    skin_layer[idx].radius = (rx, ry)

# Adiciona Subdivision Surface
sub_mod = obj.modifiers.new(name="Subdivision", type='SUBSURF')
sub_mod.levels = 2
sub_mod.render_levels = 3

# Aplica Smooth Shading
bpy.ops.object.shade_smooth()

print("Esqueleto com Skin Modifier e Subsurf criado com sucesso!")
