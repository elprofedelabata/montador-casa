"""
Renderiza con Cycles la escena exportada desde el simulador (botón «Exportar a Blender»).

Uso (sin abrir la interfaz de Blender):
    blender -b --factory-startup -P blender/render.py -- <escena.glb> <salida.png> [muestras] [ancho]

Carga la habitación, los muebles y la cámara del encuadre; pone un sol en la misma dirección que en
el simulador y un cielo físico; renderiza con la gráfica (OptiX/CUDA) y el eliminador de ruido, y
guarda la imagen y un .blend al lado por si se quiere retocar a mano.
"""

import math
import os
import sys

import bpy
from mathutils import Vector

args = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
if len(args) < 2:
    print("Uso: blender -b -P render.py -- escena.glb salida.png [muestras] [ancho]")
    sys.exit(1)
GLB, SALIDA = args[0], args[1]
MUESTRAS = int(args[2]) if len(args) > 2 else 256
ANCHO = int(args[3]) if len(args) > 3 else 1920

# ---------- Escena ----------

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=GLB)
escena = bpy.context.scene


def dato(nombre, defecto=None):
    """Datos que el simulador guarda en la escena (sol, encuadre…)"""
    for o in escena.objects:
        if nombre in o.keys():
            v = o[nombre]
            return list(v) if hasattr(v, "__len__") and not isinstance(v, str) else v
    return defecto


# ---------- Cámara: la del encuadre del simulador ----------

camaras = [o for o in escena.objects if o.type == "CAMERA"]
if not camaras:
    print("La escena no trae cámara")
    sys.exit(1)
cam = camaras[0]
escena.camera = cam
aspecto = float(dato("aspecto", 16 / 9))
fov = float(dato("fov", 50))
cam.data.sensor_fit = "VERTICAL"
cam.data.angle_y = math.radians(fov)
cam.data.clip_start = 0.05
cam.data.clip_end = 200
escena.render.resolution_x = ANCHO
escena.render.resolution_y = max(1, round(ANCHO / aspecto))
escena.render.resolution_percentage = 100

# ---------- Luz: sol en la dirección del simulador y cielo físico ----------

s = dato("sol", [-0.43, 0.86, 0.27])
# three.js tiene la y hacia arriba; Blender, la z: (x, y, z) -> (x, -z, y)
hacia_sol = Vector((s[0], -s[2], s[1])).normalized()

sol = bpy.data.lights.new("Sol", "SUN")
sol.energy = 5.0  # W/m²
sol.angle = math.radians(0.8)  # tamaño aparente del sol: sombras algo suaves
sol.color = (1.0, 0.93, 0.83)
ob_sol = bpy.data.objects.new("Sol", sol)
escena.collection.objects.link(ob_sol)
ob_sol.rotation_euler = hacia_sol.to_track_quat("Z", "Y").to_euler()  # la luz sale por -Z

mundo = bpy.data.worlds.new("Cielo")
escena.world = mundo
if getattr(mundo, "node_tree", None) is None and hasattr(mundo, "use_nodes"):
    mundo.use_nodes = True  # en Blender 5 los mundos ya traen nodos
nodos = mundo.node_tree.nodes
enlaces = mundo.node_tree.links
fondo = nodos.get("Background") or nodos.new("ShaderNodeBackground")
salida_mundo = nodos.get("World Output") or nodos.new("ShaderNodeOutputWorld")
# lo que ve la cámara de fondo: un gris claro neutro (el cielo solo ilumina)
fondo_camara = nodos.new("ShaderNodeBackground")
fondo_camara.inputs["Color"].default_value = (0.78, 0.8, 0.82, 1)
fondo_camara.inputs["Strength"].default_value = 1.0
camino = nodos.new("ShaderNodeLightPath")
mezcla = nodos.new("ShaderNodeMixShader")
enlaces.new(camino.outputs["Is Camera Ray"], mezcla.inputs["Fac"])
enlaces.new(fondo.outputs["Background"], mezcla.inputs[1])
enlaces.new(fondo_camara.outputs["Background"], mezcla.inputs[2])
enlaces.new(mezcla.outputs["Shader"], salida_mundo.inputs["Surface"])
try:
    cielo = nodos.new("ShaderNodeTexSky")
    for tipo in ("MULTIPLE_SCATTERING", "NISHITA", "HOSEK_WILKIE"):
        try:
            cielo.sky_type = tipo
            break
        except TypeError:
            continue
    if hasattr(cielo, "sun_disc"):
        cielo.sun_disc = False  # el sol ya lo pone la lámpara
    if hasattr(cielo, "sun_elevation"):
        cielo.sun_elevation = math.asin(max(-1.0, min(1.0, hacia_sol.z)))
        cielo.sun_rotation = math.atan2(hacia_sol.x, hacia_sol.y)
    # el cielo físico es muy azul y enfría las paredes: se le quita parte del color
    tono = nodos.new("ShaderNodeHueSaturation")
    tono.inputs["Saturation"].default_value = 0.35
    enlaces.new(cielo.outputs["Color"], tono.inputs["Color"])
    enlaces.new(tono.outputs["Color"], fondo.inputs["Color"])
    fondo.inputs["Strength"].default_value = 0.12
except Exception as e:  # cielo liso si el nodo de cielo no está disponible
    print("Cielo físico no disponible:", e)
    fondo.inputs["Color"].default_value = (0.75, 0.82, 0.92, 1)
    fondo.inputs["Strength"].default_value = 0.8

# ---------- Cycles con la gráfica ----------

escena.render.engine = "CYCLES"
prefs = bpy.context.preferences.addons["cycles"].preferences
dispositivo = None
for tipo in ("OPTIX", "CUDA", "HIP", "ONEAPI", "METAL"):
    try:
        prefs.compute_device_type = tipo
        prefs.get_devices()
    except TypeError:
        continue
    gpus = [d for d in prefs.devices if d.type == tipo]
    if gpus:
        for d in prefs.devices:
            d.use = d.type == tipo
        dispositivo = tipo
        break
escena.cycles.device = "GPU" if dispositivo else "CPU"
print("Renderizando con", dispositivo or "CPU")

escena.cycles.samples = MUESTRAS
escena.cycles.use_adaptive_sampling = True
escena.cycles.use_denoising = True
try:
    escena.cycles.denoiser = "OPTIX" if dispositivo == "OPTIX" else "OPENIMAGEDENOISE"
except TypeError:
    pass
escena.cycles.max_bounces = 8
escena.cycles.caustics_reflective = False
escena.cycles.caustics_refractive = False

# ---------- Imagen ----------

os.makedirs(os.path.dirname(os.path.abspath(SALIDA)), exist_ok=True)
escena.render.image_settings.file_format = "PNG"
escena.render.filepath = os.path.abspath(SALIDA)
bpy.ops.render.render(write_still=True)
print("Imagen guardada en", os.path.abspath(SALIDA))

# la escena preparada, por si se quiere abrir y retocar en Blender
bpy.ops.wm.save_as_mainfile(filepath=os.path.splitext(os.path.abspath(SALIDA))[0] + ".blend")
