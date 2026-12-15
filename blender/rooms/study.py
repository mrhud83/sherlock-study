"""The Detective's Study, as a pen-and-ink drawing. A room built on blender/ink_kit.py.

  "/Applications/Blender 5.app/Contents/MacOS/Blender" -b --python blender/rooms/study.py -- blender/study_ink.blend

Units: metres. +X east (Baker Street), +Y north (the fireplace), +Z up. The proportions are
exaggerated on purpose: a 7 m ceiling, tall arched windows, spindly furniture. It is a quarter past
four in the morning: the lamps and the fire are lit, and the moon is low in the south-west.
"""
import os, sys, math, random
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import bpy, bmesh
from mathutils import Vector
from ink_kit import *
import ink_kit as kit

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
OUT = argv[0] if argv else "study_ink.blend"

W, D, H = 6.4, 5.2, 7.0
S = -2.6                       # the south wall (the door and a second window)
ZST = -4.4                     # Baker Street, one flight of seventeen steps below the floor
begin(W, D, H, S, collections=["01_Shell", "02_Fireplace", "03_Builtins", "04_Window",
                               "05_Station_ThinkingChair", "06_Station_Desk", "07_Station_PuzzleBox",
                               "08_Furniture", "09_Props", "12_Street", "13_Exterior", "14_Hall"])
scene = kit.scene
M.update(
    log=mat("logs", 0.55), flame=mat("flame", 1.0, "FLAME", emit=6.0, emit_col=(1.0, 0.62, 0.25)),
    case=mat("bookcase_wood", 0.42), case_back=mat("bookcase_back", 0.3), wool=mat("throw_wool", 0.92),
    fringe=mat("throw_fringe", 0.9, "FRINGE"), rug=mat("rug_sprig", 0.94, "RUG"), rug_border=mat("rug_border", 0.6),
    box_front=mat("puzzlebox_front", 1.0, "BOX_FRONT"), box_top=mat("puzzlebox_top", 1.0, "BOX_TOP"),
    box=mat("puzzlebox_ebony", 0.05), urn=mat("urn_black", 0.18), deal=mat("deal_table", 0.74),
    figure=M["coat"], letter=mat("letter_page", 1.0, "LETTER"),
    candle=mat("candle_flame", 1.0, "GLOW", emit=3.0, emit_col=(1.0, 0.75, 0.4)),
    owl=mat("owl_plumage", 0.6, "FLEUR"), owl_pale=mat("owl_breast", 0.9, "FLEUR"), fern=mat("fern_frond", 0.34),
    damask_pale=mat("wallpaper_damask_pale", 1.0, "DAMASK"), pedestal=mat("pedestal_stone", 0.86),
)
DARK_SPINES = {"spine_ashes", "spine_tattoo", "spine_ears", "spine_index_v", "spine_bees", "spine_whitaker",
               "spine_martyrdom", "spine_catullus", "spine_rat", "spine_petrarch"}
BOOK_TONES = [0.12, 0.22, 0.4, 0.62, 0.8, 0.9, 0.95]
BOOKS = [mat(f"book_{i}", t, "BOOK") for i, t in enumerate(BOOK_TONES)]

# ================================================================= SHELL
sh = C["01_Shell"]
T = 0.15
box("Floor", (0, S, -0.05), (W, D, 0), M["floor"], sh)
box("Ceiling", (0, S, H), (W, D, H + 0.1), M["ceiling"], sh)
box("Wall_N", (0, D, 0), (W, D + T, H), M["plaster"], sh)
west = box("Wall_W", (-T, S, 0), (0, D, H), M["plaster"], sh)
# West wall: a doorway (left of the chair) into the hall, which leads back to the dining room
HY0, HY1, HZS = -0.05, 1.05, 2.45            # the opening, and its spring line (round-headed)
boolean(west, prism("cut", arch_outline(HY0, HY1, -0.1, HZS), -T - 0.1, 0.1, M["plaster"], sh))
# East wall with a tall arched window onto Baker Street (y 2.2-3.6, sill 0.65, spring 5.0, top 5.7)
WY0, WY1, WZ0, WZS = 2.2, 3.6, 0.65, 5.0
east = box("Wall_E", (W, S, 0), (W + T, D, H), M["plaster"], sh)
boolean(east, prism("cut", arch_outline(WY0, WY1, WZ0, WZS), W - 0.1, W + T + 0.1, M["plaster"], sh))
# and a narrower one in the south-east corner, looking down Baker Street (y -2.3 to -1.2)
EY0, EY1, EZ0, EZS = -2.3, -1.2, 0.8, 4.3
boolean(east, prism("cut", arch_outline(EY0, EY1, EZ0, EZS), W - 0.1, W + T + 0.1, M["plaster"], sh))
# South wall: the door (with a fanlight) and a second, narrower arched window
DX0, DX1, DZ = 0.95, 2.05, 3.0
SX0, SX1, SZ0, SZS = 3.7, 4.9, 0.8, 4.3
south = box("Wall_S", (0, S - T, 0), (W, S, H), M["plaster"], sh)
boolean(south, slab_xz("cut", arch_outline(DX0, DX1, -0.1, DZ), S - T - 0.1, S + 0.1, M["plaster"], sh))
boolean(south, slab_xz("cut", arch_outline(SX0, SX1, SZ0, SZS), S - T - 0.1, S + 0.1, M["plaster"], sh))
for nm, a, b in [("N", (0, D - 0.03, 0), (W, D, 0.18)), ("W_a", (0, S, 0), (0.03, HY0 - 0.12, 0.18)),
                 ("W_b", (0, HY1 + 0.12, 0), (0.03, D, 0.18)),
                 ("E_0", (W - 0.03, S, 0), (W, EY0, 0.18)),
                 ("E_a", (W - 0.03, EY1, 0), (W, WY0, 0.18)),
                 ("E_b", (W - 0.03, WY1, 0), (W, D, 0.18)),
                 ("S_a", (0, S, 0), (DX0 - 0.12, S + 0.03, 0.18)),
                 ("S_b", (DX1 + 0.12, S, 0), (W, S + 0.03, 0.18))]:
    box(f"Skirting_{nm}", a, b, M["trim"], sh)
box("Cornice_N", (0, D - 0.12, H - 0.25), (W, D, H), M["trim"], sh)
box("Cornice_S", (0, S, H - 0.25), (W, S + 0.12, H), M["trim"], sh)
box("Cornice_W", (0, S, H - 0.25), (0.12, D, H), M["trim"], sh)
box("Cornice_E", (W - 0.12, S, H - 0.25), (W, D, H), M["trim"], sh)
# a ceiling rose for the gasolier
lathe("CeilingRose", [(0, H), (0.32, H), (0.28, H - 0.04), (0.16, H - 0.07), (0.05, H - 0.09), (0, H - 0.09)], (0, 0, 0), M["trim"], sh, 28).location = (3.2, 0.9, 0)

# ================================================================= FIREPLACE + chimney breast
fp = C["02_Fireplace"]
CB0, CB1, CBY = 2.35, 4.05, D - 0.42
box("ChimneyBreast", (CB0, CBY, 0), (CB1, D, H), M["damask_pale"], fp)
face_material(bpy.data.objects["ChimneyBreast"], M["damask_pale"], lambda n: True)
MX0, MX1 = 2.45, 3.95           # mantel surround
surround = slab_xz("Mantel_Surround", [(MX0, 0), (MX1, 0), (MX1, 1.42), (MX0, 1.42)], CBY - 0.12, CBY, M["marble"], fp)
boolean(surround, slab_xz("cut", arch_outline(2.78, 3.62, -0.1, 0.62), CBY - 0.3, CBY + 0.1, M["marble"], fp))
for x in (MX0 + 0.08, MX1 - 0.08):   # pilasters and corbels
    box(f"Mantel_Pilaster_{x:.2f}", (x - 0.08, CBY - 0.17, 0), (x + 0.08, CBY - 0.12, 1.2), M["marble"], fp, 0.01)
    box(f"Mantel_Corbel_{x:.2f}", (x - 0.09, CBY - 0.24, 1.12), (x + 0.09, CBY - 0.12, 1.42), M["marble"], fp, 0.03, 3)
box("Mantel_Shelf", (MX0 - 0.1, CBY - 0.3, 1.42), (MX1 + 0.1, CBY, 1.5), M["marble"], fp, 0.02, 3)
# hollow firebox: back wall, cheeks and hearth floor, so the fire shows through the arch
box("Firebox_Back", (2.75, CBY + 0.3, 0), (3.65, CBY + 0.36, 1.05), M["soot"], fp)
box("Firebox_Cheek_L", (2.72, CBY - 0.1, 0), (2.8, CBY + 0.36, 1.05), M["soot"], fp)
box("Firebox_Cheek_R", (3.6, CBY - 0.1, 0), (3.68, CBY + 0.36, 1.05), M["soot"], fp)
box("Firebox_Floor", (2.75, CBY - 0.1, 0), (3.65, CBY + 0.36, 0.03), M["soot"], fp)
box("Firebox_Roof", (2.75, CBY - 0.1, 0.98), (3.65, CBY + 0.36, 1.05), M["soot"], fp)
# open the arch through the chimney breast itself (new faces take the soot material)
# (cut right through, so no wall is left standing on the firebox back to flicker against it)
cb = bpy.data.objects["ChimneyBreast"]
boolean(cb, slab_xz("cut", arch_outline(2.78, 3.62, -0.1, 0.62), CBY - 0.3, D + 0.2, M["soot"], fp))
if M["soot"].name not in [sl.material.name for sl in cb.material_slots if sl.material]:
    cb.data.materials.append(M["soot"])
soot_i = [sl.material.name for sl in cb.material_slots].index(M["soot"].name)
for poly in cb.data.polygons:          # the arch's own faces, inside the opening, are soot
    c_ = poly.center
    if 2.77 < c_.x < 3.63 and c_.z < 1.06 and c_.y > CBY + 0.005:
        poly.material_index = soot_i
# and so are the inner faces of the marble surround's arch (a bright sliver of marble there reads as a hole)
sr = bpy.data.objects["Mantel_Surround"]
if M["soot"].name not in [sl.material.name for sl in sr.material_slots if sl.material]:
    sr.data.materials.append(M["soot"])
si = [sl.material.name for sl in sr.material_slots].index(M["soot"].name)
for poly in sr.data.polygons:
    c_ = poly.center
    if 2.77 < c_.x < 3.63 and c_.z < 1.06 and abs(poly.normal.y) < 0.5:
        poly.material_index = si
box("Hearth", (MX0 - 0.15, CBY - 0.5, 0), (MX1 + 0.15, CBY - 0.12, 0.05), M["marble"], fp, 0.01)
box("Grate_Bar", (2.88, CBY - 0.02, 0.12), (3.52, CBY + 0.02, 0.15), M["iron"], fp)
for x in (2.9, 3.5):
    box(f"Grate_Leg_{x}", (x - 0.015, CBY - 0.04, 0.05), (x + 0.015, CBY + 0.2, 0.16), M["iron"], fp)
for i, (y, ang) in enumerate([(CBY + 0.08, 0.12), (CBY + 0.14, -0.1), (CBY + 0.1, 0.0)]):
    lg = cyl(f"Log_{i}", (2.92, y, 0.2 + 0.05 * (i == 2)), 0.055, 0.56, M["log"], fp, 12)
    lg.rotation_euler = (0, math.pi / 2, ang)

def flame(name, x, y, z, h, w, lean, m, c):
    pts = []
    for i in range(25):
        t = i / 24
        a = math.pi * t
        rad = w * math.sin(a) ** 1.2 * (1 - 0.55 * t)
        px = rad * math.cos(0) * (1 if True else 1)
        pts.append((t, rad))
    outline = []
    for t, rad in pts:
        sway = math.sin(t * 5.0) * 0.05 * h * lean + lean * t * t * 0.25 * h
        outline.append((x + sway + rad, z + t * h))
    for t, rad in reversed(pts):
        sway = math.sin(t * 5.0) * 0.05 * h * lean + lean * t * t * 0.25 * h
        outline.append((x + sway - rad * 0.8, z + t * h))
    outline = [p for i, p in enumerate(outline) if i == 0 or (abs(p[0] - outline[i - 1][0]) + abs(p[1] - outline[i - 1][1])) > 1e-4]
    o = slab_xz(name, outline, y - 0.015, y + 0.015, m, c)
    o["flame_base"] = z; o["flame_h"] = h
    return o

# a good fire, as in the plate: tongues across the whole of the grate, tallest at the middle, the back
# ones taller (they rise from the upper logs), each leaning its own way
FIRE = [(2.9, 0.34, 0.06, 0.9, 0.10), (3.0, 0.5, 0.075, -0.6, 0.04), (3.1, 0.62, 0.085, 0.7, 0.12),
        (3.2, 0.7, 0.09, -0.4, 0.06), (3.3, 0.6, 0.08, 0.8, 0.13), (3.4, 0.5, 0.075, -0.7, 0.05),
        (3.5, 0.36, 0.06, 0.5, 0.1), (3.2, 0.42, 0.07, 0.3, 0.0)]
for i, (x, h, w, lean, dy) in enumerate(FIRE):
    flame(f"Flame_{i}", x, CBY + 0.04 + dy, 0.2, h, w, lean, M["flame"], fp)
fire = bpy.data.lights.new("Fire_Glow", "POINT"); fire.energy = 320; fire.color = (1.0, 0.55, 0.25); fire.shadow_soft_size = 0.12
fo = bpy.data.objects.new("Fire_Glow", fire); fo.location = (3.2, CBY + 0.05, 0.4); C["10_Lighting"].objects.link(fo)

# Mantel: General Gordon hung crooked on the breast in a carved gilt frame; on the shelf a skull, a
# lit candle, a trophy urn and a bracket clock; letters transfixed by a jack-knife.
mz = 1.5
PCX, PCZ, PT = 3.2, 2.42, math.radians(1.5)     # the portrait's centre, and its tilt (right side down: barely)
PHW, PHH, PB = 0.36, 0.24, 0.075                 # canvas half width and height, frame width (landscape: the plate of the room)
pframe = []
for nm, a, b_ in [("L", (-PHW - PB, -PHH - PB), (-PHW, PHH + PB)), ("R", (PHW, -PHH - PB), (PHW + PB, PHH + PB)),
                  ("T", (-PHW, PHH), (PHW, PHH + PB)), ("B", (-PHW, -PHH - PB), (PHW, -PHH))]:
    pframe.append(box(f"Picture_Portrait_Frame_{nm}", (PCX + a[0], CBY - 0.06, PCZ + a[1]), (PCX + b_[0], CBY - 0.004, PCZ + b_[1]), M["brass"], fp, 0.022, 3))
# the sight edge: a slip of darker moulding just round the canvas
for nm, a, b_ in [("L", (-PHW - 0.018, -PHH - 0.018), (-PHW, PHH + 0.018)), ("R", (PHW, -PHH - 0.018), (PHW + 0.018, PHH + 0.018)),
                  ("T", (-PHW, PHH), (PHW, PHH + 0.018)), ("B", (-PHW, -PHH - 0.018), (PHW, -PHH))]:
    pframe.append(box(f"Picture_Portrait_Slip_{nm}", (PCX + a[0], CBY - 0.068, PCZ + a[1]), (PCX + b_[0], CBY - 0.05, PCZ + b_[1]), M["walnut"], fp))
for sx in (-1, 1):                                # carved cartouches at the corners, and on the sides
    for sz in (-1, 1):
        pframe.append(sphere(f"Picture_Portrait_Corner_{sx}_{sz}", (PCX + sx * (PHW + PB * 0.45), CBY - 0.068, PCZ + sz * (PHH + PB * 0.45)), 0.062, M["brass"], fp, (1.0, 0.35, 1.0)))
        pframe.append(sphere(f"Picture_Portrait_Boss_{sx}_{sz}", (PCX + sx * (PHW + PB * 0.45), CBY - 0.09, PCZ + sz * (PHH + PB * 0.45)), 0.022, M["walnut"], fp))
    pframe.append(sphere(f"Picture_Portrait_Side_{sx}", (PCX + sx * (PHW + PB * 0.5), CBY - 0.066, PCZ), 0.05, M["brass"], fp, (0.55, 0.3, 1.5)))
pframe.append(sphere("Picture_Portrait_Crest", (PCX, CBY - 0.07, PCZ + PHH + PB + 0.03), 0.085, M["brass"], fp, (1.5, 0.35, 0.8)))
pframe.append(sphere("Picture_Portrait_CrestBoss", (PCX, CBY - 0.095, PCZ + PHH + PB + 0.035), 0.03, M["walnut"], fp))
pframe.append(sphere("Picture_Portrait_Apron", (PCX, CBY - 0.068, PCZ - PHH - PB - 0.015), 0.06, M["brass"], fp, (1.6, 0.35, 0.6)))
join("Picture_Portrait_Frame", pframe, (PCX, CBY, PCZ)).rotation_euler = (0, PT, 0)
pc_ = art("Picture_Portrait_Canvas", "room_plate", (PCX - PHW, CBY - 0.056, PCZ - PHH), (PCX + PHW, CBY - 0.04, PCZ + PHH), fp, FACE_S)
turn(pc_, (0, PT, 0))
pc_["atlas_tilt"] = PT                            # so the bake maps the picture square onto its tilted canvas
# its cord, up to a nail
rod("Picture_Portrait_Cord_L", (PCX - 0.2, CBY - 0.01, PCZ + PHH + 0.07), (PCX - 0.01, CBY - 0.01, PCZ + PHH + 0.32), 0.003, M["walnut"], fp)
rod("Picture_Portrait_Cord_R", (PCX + 0.16, CBY - 0.01, PCZ + PHH + 0.04), (PCX - 0.01, CBY - 0.01, PCZ + PHH + 0.32), 0.003, M["walnut"], fp)
sphere("Picture_Portrait_Nail", (PCX - 0.01, CBY - 0.012, PCZ + PHH + 0.32), 0.012, M["brass"], fp)
# the skull, turned a little toward the room, and a candle burning beside it
skull("Skull_Mantel", (2.62, CBY - 0.16, mz), (0, 0, math.radians(-18)), fp)
lathe("Mantel_Candlestick", [(0, 0), (0.05, 0), (0.052, 0.01), (0.022, 0.025), (0.012, 0.05), (0.012, 0.13), (0.02, 0.14), (0.026, 0.155), (0, 0.155)],
      (2.84, CBY - 0.2, mz), M["brass"], fp, 16)
cyl("Mantel_Candle", (2.84, CBY - 0.2, mz + 0.155), 0.013, 0.12, M["china"], fp, 12)
cyl("Mantel_Candle_Wick", (2.84, CBY - 0.2, mz + 0.275), 0.0015, 0.008, M["soot"], fp, 6)
flame_tongue("Mantel_Candle_Flame", (2.84, CBY - 0.2, mz + 0.279), 0.04, 0.009, fp)
point_light("Mantel_Candle_Light", (2.84, CBY - 0.22, mz + 0.31), 5, 0.012, (1.0, 0.72, 0.4))
# a two-handled trophy urn with its lid
lathe("Mantel_Urn", [(0, 0), (0.05, 0), (0.05, 0.012), (0.024, 0.03), (0.02, 0.055), (0.05, 0.09), (0.068, 0.15), (0.06, 0.2),
                     (0.036, 0.225), (0.044, 0.24), (0.03, 0.255), (0.012, 0.29), (0.016, 0.305), (0, 0.315)], (3.5, CBY - 0.17, mz), M["brass"], fp, 22)
for sx in (-1, 1):
    rod(f"Mantel_Urn_Handle_{sx}a", (3.5 + sx * 0.06, CBY - 0.17, mz + 0.2), (3.5 + sx * 0.095, CBY - 0.17, mz + 0.19), 0.006, M["brass"], fp)
    rod(f"Mantel_Urn_Handle_{sx}b", (3.5 + sx * 0.095, CBY - 0.17, mz + 0.19), (3.5 + sx * 0.068, CBY - 0.17, mz + 0.12), 0.006, M["brass"], fp)
# a bracket clock with an arched top, its dial on the front
BCX, BCY_ = 3.76, CBY - 0.17
box("Mantel_Clock_Plinth", (BCX - 0.13, BCY_ - 0.075, mz), (BCX + 0.13, BCY_ + 0.075, mz + 0.03), M["ebony"], fp, 0.006)
slab_xz("Mantel_Clock_Case", arch_outline(BCX - 0.11, BCX + 0.11, mz + 0.03, mz + 0.22, 16), BCY_ - 0.06, BCY_ + 0.06, M["walnut"], fp)
art("Mantel_Clock_Dial", "clockface", (BCX - 0.07, BCY_ - 0.066, mz + 0.1), (BCX + 0.07, BCY_ - 0.06, mz + 0.24), fp, FACE_S, frame=M["brass"])
for sx in (-1, 0, 1):
    sphere(f"Mantel_Clock_Finial_{sx}", (BCX + 0.1 * sx, BCY_, mz + 0.345 + 0.025 * (sx == 0) - 0.1 * (sx != 0)), 0.018, M["brass"], fp)
for sx in (-1, 1):
    sphere(f"Mantel_Clock_Foot_{sx}", (BCX + 0.11 * sx, BCY_ - 0.05, mz + 0.01), 0.014, M["brass"], fp)
# the carving of the chimneypiece: fluted pilasters with capitals and scrolled brackets, a tablet on
# the frieze, a moulded arch with its keystone, and leaves in the spandrels
for x in (MX0 + 0.08, MX1 - 0.08):
    for k in (-1, 0, 1):
        box(f"Mantel_Flute_{x:.2f}_{k}", (x + 0.04 * k - 0.006, CBY - 0.174, 0.12), (x + 0.04 * k + 0.006, CBY - 0.17, 1.0), M["walnut"], fp)
    box(f"Mantel_Capital_{x:.2f}", (x - 0.1, CBY - 0.2, 1.02), (x + 0.1, CBY - 0.12, 1.1), M["marble"], fp, 0.012, 2)
    box(f"Mantel_PilasterBase_{x:.2f}", (x - 0.1, CBY - 0.2, 0.0), (x + 0.1, CBY - 0.12, 0.12), M["marble"], fp, 0.01, 2)
    for sx in (-1, 1):
        sc = cyl(f"Mantel_Volute_{x:.2f}_{sx}", (x + 0.06 * sx, CBY - 0.245, 1.17), 0.04, 0.12, M["marble"], fp, 16)
        sc.rotation_euler = (math.pi / 2, 0, 0)
        sphere(f"Mantel_VoluteEye_{x:.2f}_{sx}", (x + 0.06 * sx, CBY - 0.25, 1.17), 0.016, M["walnut"], fp)
box("Mantel_Tablet", (3.02, CBY - 0.15, 1.17), (3.38, CBY - 0.12, 1.37), M["marble"], fp, 0.012, 2)
sphere("Mantel_Tablet_Oval", (3.2, CBY - 0.155, 1.27), 0.065, M["marble"], fp, (1.4, 0.25, 0.9))
sphere("Mantel_Tablet_OvalBoss", (3.2, CBY - 0.17, 1.27), 0.025, M["walnut"], fp, (1.0, 0.5, 1.0))
box("Mantel_Frieze_Bead", (MX0 + 0.18, CBY - 0.135, 1.115), (MX1 - 0.18, CBY - 0.12, 1.135), M["marble"], fp)
ring = slab_xz("Mantel_ArchMoulding", arch_outline(2.72, 3.68, 0.02, 0.62), CBY - 0.15, CBY - 0.12, M["marble"], fp)
boolean(ring, slab_xz("cut", arch_outline(2.79, 3.61, -0.1, 0.62), CBY - 0.3, CBY + 0.1, M["marble"], fp))
box("Mantel_Keystone", (3.15, CBY - 0.16, 0.98), (3.25, CBY - 0.12, 1.1), M["marble"], fp, 0.006)
for sx in (-1, 1):
    for k in range(3):
        lf = sphere(f"Mantel_Leaf_{sx}_{k}", (3.2 + sx * (0.36 + 0.05 * k), CBY - 0.13, 0.86 + 0.06 * k), 0.04, M["marble"], fp, (1.4, 0.3, 0.55))
        lf.rotation_euler = (0, sx * (0.6 + 0.3 * k), 0)
# fire-dogs before the logs
for x in (2.86, 3.54):
    lathe(f"FireDog_{x}", [(0, 0), (0.035, 0), (0.03, 0.03), (0.014, 0.06), (0.014, 0.2), (0.03, 0.24), (0.034, 0.27), (0.02, 0.3), (0, 0.31)],
          (x, CBY - 0.1, 0.0), M["iron"], fp, 12)
    box(f"FireDog_Bar_{x}", (x - 0.012, CBY - 0.1, 0.03), (x + 0.012, CBY + 0.22, 0.06), M["iron"], fp)
# the jack-knife, driven into the centre of the mantel with the unanswered letters
for k, (dx, rot) in enumerate([(-0.03, 0.12), (0.02, -0.08), (0.0, 0.03)]):
    lt = box(f"Mantel_Letter_{k}", (3.08 + dx, CBY - 0.315 - k * 0.002, 1.24 + k * 0.01), (3.24 + dx, CBY - 0.313 - k * 0.002, 1.47), M["note"], fp)
    turn(lt, (0, rot, 0))
    face_material(lt, M["paper"], lambda n: abs(n.y) < 0.5)
box("Mantel_Knife_Handle", (3.135, CBY - 0.42, 1.43), (3.165, CBY - 0.32, 1.455), M["ebony"], fp, 0.004)
box("Mantel_Knife_Bolster", (3.13, CBY - 0.325, 1.425), (3.17, CBY - 0.318, 1.46), M["brass"], fp)
# a coal-scuttle of cigars beside the hearth
lathe("CoalScuttle", [(0, 0), (0.14, 0), (0.17, 0.2), (0.19, 0.3), (0.0, 0.3)], (2.05, CBY - 0.5, 0), M["iron"], fp, 20)
for k in range(9):
    a = k * 2.4
    cg = cyl(f"Cigar_{k}", (2.05 + 0.07 * math.cos(a), CBY - 0.5 + 0.07 * math.sin(a), 0.22), 0.012, 0.16, M["log"], fp, 8)
    cg.rotation_euler = (0.25 * math.sin(a), 0.25 * math.cos(a), 0)
# A tall black urn by the hearth
lathe("Urn", [(0, 0), (0.11, 0), (0.09, 0.05), (0.08, 0.12), (0.17, 0.32), (0.2, 0.48), (0.14, 0.66),
              (0.08, 0.74), (0.09, 0.8), (0.12, 0.83), (0, 0.84)], (4.3, CBY - 0.3, 0), M["urn"], fp, 28)

# ================================================================= BOOKCASES + wallpaper strips
bc = C["03_Builtins"]
def titled_book(name, cell, x, sz, y1, c):
    """A volume whose spine carries a legible title from the atlas (spines are 84:420)."""
    w, h, d = 0.072, 0.36, 0.24
    o = box(name, (x, y1 - 0.03 - d, sz + 0.03), (x + w, y1 - 0.03, sz + 0.03 + h), BOOKS[1 if cell in DARK_SPINES else 5], c)
    o["atlas"] = cell; o["atlas_rot"] = 0
    face_material(o, M["art"], FACE_S)
    return x + w + 0.003

CURIO_KINDS = ["globe", "jar", "clock", "bust", "bottle", "scroll", "skull", "hourglass"]
def curio(name, kind, x, sz, y1, c):
    """Something other than a book on a shelf, standing at x on the shelf at height sz. Returns the
    shelf width it takes."""
    z, yc = sz + 0.03, y1 - 0.17
    if kind == "globe":
        lathe(f"{name}_Stand", [(0, 0), (0.045, 0), (0.04, 0.012), (0.01, 0.03), (0.008, 0.07), (0, 0.07)], (x + 0.07, yc, z), M["walnut"], c, 12)
        sphere(f"{name}_Globe", (x + 0.07, yc, z + 0.13), 0.062, M["marble"], c, segs=(16, 10))
        lathe(f"{name}_Meridian", [(0.066, -0.004), (0.072, -0.004), (0.072, 0.004), (0.066, 0.004)], (x + 0.07, yc, z + 0.13), M["brass"], c, 20).rotation_euler = (math.pi / 2, 0, 0.4)
        return 0.15
    if kind == "jar":
        h = random.uniform(0.12, 0.17)
        lathe(f"{name}_Jar", [(0, 0), (0.045, 0), (0.048, h * 0.9), (0.03, h), (0, h)], (x + 0.05, yc, z), M["glass"], c, 14)
        sphere(f"{name}_Specimen", (x + 0.05, yc, z + h * 0.42), 0.032, M["walnut"], c, (1.0, 1.0, 1.4))
        cyl(f"{name}_Lid", (x + 0.05, yc, z + h), 0.034, 0.016, M["ebony"], c, 12)
        return 0.11
    if kind == "clock":
        box(f"{name}_Case", (x, yc - 0.04, z), (x + 0.1, yc + 0.04, z + 0.14), M["ebony"], c, 0.006)
        art(f"{name}_Dial", "clockface", (x + 0.015, yc - 0.046, z + 0.04), (x + 0.085, yc - 0.04, z + 0.11), c, FACE_S, frame=M["brass"])
        return 0.12
    if kind == "bust":
        lathe(f"{name}_Plinth", [(0, 0), (0.04, 0), (0.04, 0.03), (0.022, 0.05), (0, 0.05)], (x + 0.06, yc, z), M["china"], c, 12)
        sphere(f"{name}_Shoulders", (x + 0.06, yc, z + 0.08), 0.05, M["china"], c, (1.0, 0.6, 0.6))
        sphere(f"{name}_Head", (x + 0.06, yc, z + 0.15), 0.035, M["china"], c, (0.9, 1.0, 1.15))
        return 0.13
    if kind == "bottle":
        h = random.uniform(0.14, 0.2)
        lathe(f"{name}_Bottle", [(0, 0), (0.03, 0), (0.032, h * 0.65), (0.012, h * 0.8), (0.01, h), (0, h)], (x + 0.035, yc, z), M["ebony"], c, 12)
        box(f"{name}_Label", (x + 0.015, yc - 0.033, z + h * 0.25), (x + 0.055, yc - 0.03, z + h * 0.5), M["note"], c)
        return 0.08
    if kind == "scroll":
        for k, (a_, zz) in enumerate([(0.35, 0.03), (-0.3, 0.06)]):
            rod(f"{name}_Roll_{k}", (x, yc - 0.06, z + zz + 0.03 * math.sin(a_)), (x + 0.24, yc + 0.06, z + zz - 0.03 * math.sin(a_)), 0.022, M["paper"], c, 0.022, 12)
        rod(f"{name}_Ribbon", (x + 0.11, yc - 0.03, z + 0.03), (x + 0.12, yc - 0.02, z + 0.085), 0.006, M["walnut"], c)
        return 0.26
    if kind == "skull":
        skull(f"Skull_{name}", (x + 0.06, yc, z), (0, 0, math.radians(random.uniform(-25, 25))), c)
        bpy.data.objects[f"Skull_{name}"].scale = (0.55, 0.55, 0.55)
        return 0.13
    if kind == "hourglass":
        for zz in (0.0, 0.15):
            cyl(f"{name}_Plate_{zz}", (x + 0.045, yc, z + zz), 0.04, 0.012, M["walnut"], c, 12)
        for k in range(3):
            a_ = k * 2 * math.pi / 3
            rod(f"{name}_Post_{k}", (x + 0.045 + 0.032 * math.cos(a_), yc + 0.032 * math.sin(a_), z), (x + 0.045 + 0.032 * math.cos(a_), yc + 0.032 * math.sin(a_), z + 0.16), 0.004, M["walnut"], c)
        lathe(f"{name}_Glass", [(0, 0.012), (0.026, 0.02), (0.02, 0.06), (0.004, 0.081), (0.02, 0.1), (0.026, 0.14), (0, 0.15)], (x + 0.045, yc, z), M["glass"], c, 12)
        lathe(f"{name}_Sand", [(0, 0.014), (0.022, 0.02), (0.012, 0.045), (0, 0.05)], (x + 0.045, yc, z), M["bone"], c, 10)
        return 0.1
    return 0.0

def bookcase(tag, x0, x1, top=4.25, titles=None, curios=0.0):
    titles = titles or {}
    crng = random.Random(tag)
    y0, y1 = D - 0.38, D
    box(f"{tag}_Side_L", (x0, y0, 0), (x0 + 0.05, y1, top), M["case"], bc)
    box(f"{tag}_Side_R", (x1 - 0.05, y0, 0), (x1, y1, top), M["case"], bc)
    box(f"{tag}_Back", (x0, y1 - 0.02, 0), (x1, y1, top), M["case_back"], bc)
    box(f"{tag}_Plinth", (x0, y0 - 0.02, 0), (x1, y1, 0.16), M["case"], bc)
    box(f"{tag}_Crown", (x0 - 0.05, y0 - 0.06, top), (x1 + 0.05, y1, top + 0.1), M["case"], bc, 0.01)
    box(f"{tag}_CrownLip", (x0 - 0.07, y0 - 0.08, top + 0.1), (x1 + 0.07, y1, top + 0.13), M["case"], bc)
    me = bpy.data.meshes.new(f"{tag}_Books"); bm = bmesh.new()
    mats = []
    z = 0.16
    shelves = []
    while z < top - 0.3:
        shelves.append(z); z += 0.43
    for si, sz in enumerate(shelves):
        box(f"{tag}_Shelf_{sz:.2f}", (x0 + 0.05, y0, sz), (x1 - 0.05, y1, sz + 0.03), M["case"], bc)
        x = x0 + 0.06
        run = titles.get(si)
        while x < x1 - 0.1:
            if run and x > x0 + 0.28:          # a run of titled volumes near the middle of the shelf
                for k, cell in enumerate(run):
                    x = titled_book(f"{tag}_Title_{si}_{k}", cell, x, sz, y1, bc)
                run = None
                continue
            if curios and x > x0 + 0.12 and crng.random() < curios:
                kind = crng.choice(CURIO_KINDS)
                wd = 0.26 if kind == "scroll" else 0.16
                if x + wd < x1 - 0.06:
                    x += curio(f"{tag}_Curio_{si}_{int(x * 100)}", kind, x + 0.01, sz, y1, bc) + 0.02
                    continue
            roll = random.random()
            if roll < 0.06:                    # gap
                x += random.uniform(0.05, 0.14); continue
            if roll < 0.14:                    # a stack lying flat
                sw = random.uniform(0.16, 0.24)
                if x + sw > x1 - 0.06: break
                zz = sz + 0.03
                for k in range(random.randint(2, 5)):
                    hh = random.uniform(0.03, 0.05)
                    add_book(bm, mats, (x + random.uniform(-0.01, 0.01), y1 - 0.29, zz), (x + sw, y1 - 0.04, zz + hh))
                    zz += hh
                x += sw + 0.02; continue
            if roll < 0.19 and x > x0 + 0.2:     # a gap, and a volume leaning across it on its neighbour
                w = random.uniform(0.03, 0.05); h = random.uniform(0.24, 0.32); a_ = math.radians(random.uniform(9, 17))
                span = w * math.cos(a_) + h * math.sin(a_)
                if x + span + 0.04 > x1 - 0.06: break
                add_book(bm, mats, (x, y1 - 0.03 - 0.24, sz + 0.03), (x + w, y1 - 0.03, sz + 0.03 + h), lean=a_)
                x += span + 0.003; continue
            # mostly octavos, then the odd run of tall folios and squat duodecimos, shelved by size
            kind = random.random()
            if kind < 0.12:   w, h = random.uniform(0.05, 0.075), random.uniform(0.36, 0.395)
            elif kind < 0.3:  w, h = random.uniform(0.018, 0.032), random.uniform(0.17, 0.22)
            else:             w, h = random.uniform(0.025, 0.055), random.uniform(0.24, 0.33)
            d = min(0.33, h * 0.72 + random.uniform(-0.02, 0.03))
            n_run = random.randint(1, 4) if kind < 0.3 else 1
            for _ in range(n_run):
                if x + w > x1 - 0.06: break
                add_book(bm, mats, (x, y1 - 0.03 - d, sz + 0.03), (x + w, y1 - 0.03 - random.uniform(0, 0.025), sz + 0.03 + h * random.uniform(0.97, 1.0)))
                x += w + random.uniform(0, 0.004)
            if x + 0.02 > x1 - 0.06: break
    bm.to_mesh(me); bm.free()
    o = new_obj(f"{tag}_Books", me, bc, BOOKS)

def add_book(bm, mats, mn, mx, lean=0.0):
    """One volume. lean: tipped over to the right by this angle, resting on its bottom-left edge."""
    r = bmesh.ops.create_cube(bm, size=1.0)
    mi = random.choices(range(len(BOOKS)), weights=[3, 3, 3, 3, 4, 4, 3])[0]
    ca, sa = math.cos(lean), math.sin(lean)
    for v in r["verts"]:
        x, y, z = (mn[0] + (v.co.x + 0.5) * (mx[0] - mn[0]), mn[1] + (v.co.y + 0.5) * (mx[1] - mn[1]), mn[2] + (v.co.z + 0.5) * (mx[2] - mn[2]))
        if lean:
            dx, dz = x - mn[0], z - mn[2]
            x, z = mn[0] + dx * ca + dz * sa, mn[2] - dx * sa + dz * ca + (mx[0] - mn[0]) * sa
        v.co = Vector((x, y, z))
    vs = set(r["verts"])
    for f_ in bm.faces:
        if all(v in vs for v in f_.verts): f_.material_index = mi

# His own monographs and the commonplace index (west); the reference shelf, the bookseller's
# disguise from his return, and one story the world is not yet prepared for (east).
bookcase("Bookcase_L", 0.85, 2.2, titles={3: ["spine_ashes", "spine_index_v"]}, curios=0.055)
bookcase("Bookcase_R", 4.2, 5.55, titles={3: ["spine_rat", "spine_bradshaw"]}, curios=0.05)

# On top of the bookcases: a raven under a glass dome (west), and a serpent in spirits beside a
# stuffed owl (east).
BTOP = 4.25 + 0.13
def raven(name, loc, c):
    """A stuffed raven on a branch, facing +x (to the right as one looks at the bookcase)."""
    x, y, z = loc
    P = [sphere(f"{name}_Body", (x, y, z + 0.17), 0.1, M["cat"], c, (1.35, 0.75, 0.8)),
         sphere(f"{name}_Head", (x + 0.11, y, z + 0.27), 0.048, M["cat"], c, (1.15, 0.9, 1.0)),
         sphere(f"{name}_Throat", (x + 0.09, y, z + 0.215), 0.045, M["cat"], c, (0.9, 0.8, 1.1))]
    P.append(rod(f"{name}_Beak", (x + 0.15, y, z + 0.272), (x + 0.215, y, z + 0.252), 0.017, M["ebony"], c, 0.003, 8))
    P.append(sphere(f"{name}_Eye", (x + 0.13, y - 0.038, z + 0.282), 0.008, M["paper"], c, segs=(8, 6)))
    P.append(rod(f"{name}_Tail", (x - 0.09, y, z + 0.15), (x - 0.22, y, z + 0.08), 0.035, M["cat"], c, 0.02, 8))
    P.append(sphere(f"{name}_Wing", (x - 0.01, y - 0.05, z + 0.165), 0.085, M["cat"], c, (1.55, 0.35, 0.7)))
    for k in (-1, 1):
        P.append(rod(f"{name}_Leg_{k}", (x + 0.01 * k, y + 0.02 * k, z + 0.1), (x + 0.015 * k, y + 0.02 * k, z + 0.06), 0.005, M["ebony"], c))
    P.append(rod(f"{name}_Branch", (x - 0.14, y, z + 0.055), (x + 0.15, y, z + 0.065), 0.014, M["walnut"], c, 0.009, 8))
    P.append(rod(f"{name}_Post", (x - 0.02, y, z), (x - 0.02, y, z + 0.06), 0.012, M["walnut"], c))
    return join(name, P, loc)
RVX, RVY = 1.78, D - 0.2
# a tall bell jar on a moulded ebony plinth, as in the plate: straight sides and a round-arched top,
# with the raven on its branch well inside it
lathe("Raven_Base", [(0, 0), (0.2, 0), (0.2, 0.03), (0.185, 0.045), (0.185, 0.065), (0.175, 0.075), (0, 0.075)], (RVX, RVY, BTOP), M["ebony"], bc, 28)
raven("Raven", (RVX, RVY, BTOP + 0.075), bc)
_jar = [(0, 0.075), (0.158, 0.075), (0.158, 0.47)] + [(0.158 * math.cos(math.radians(a)), 0.47 + 0.17 * math.sin(math.radians(a))) for a in range(10, 91, 10)]
lathe("Raven_Dome", _jar, (RVX, RVY, BTOP), M["glass"], bc, 32)
sphere("Raven_DomeKnob", (RVX, RVY, BTOP + 0.655), 0.018, M["ebony"], bc)
# seen from across the room these sit well up in the dark: make them big enough to read, as in the plate
def enlarge(prefix, pivot, k):
    for o in list(bpy.data.objects):
        if o.name.startswith(prefix):
            o.location = Vector(pivot) + (o.location - Vector(pivot)) * k
            o.scale = o.scale * k
enlarge("Raven", (RVX, RVY, BTOP), 1.25)
# (the bird alone is brought back down, so it sits inside its jar and does not fill it)
for o in list(bpy.data.objects):
    if o.name == "Raven":
        o.location = Vector((RVX, RVY, BTOP + 0.075 * 1.25)) + (o.location - Vector((RVX, RVY, BTOP + 0.075 * 1.25))) * 0.66
        o.scale = o.scale * 0.66
# the serpent, coiled in a tall jar of spirits
SJX, SJY = 4.6, D - 0.2
lathe("SpecimenJar_Glass", [(0, 0), (0.09, 0), (0.095, 0.24), (0.07, 0.27), (0.065, 0.29), (0, 0.29)], (SJX, SJY, BTOP), M["glass"], bc, 24)
cyl("SpecimenJar_Lid", (SJX, SJY, BTOP + 0.29), 0.072, 0.03, M["ebony"], bc, 18)
cyl("SpecimenJar_Knob", (SJX, SJY, BTOP + 0.32), 0.018, 0.02, M["brass"], bc, 10)
prev = None
for k in range(40):
    t = k / 39
    a_ = t * math.pi * 5.0
    rr = 0.055 * (1 - 0.35 * t)
    p_ = (SJX + rr * math.cos(a_), SJY + rr * math.sin(a_), BTOP + 0.03 + 0.17 * t)
    if prev:
        rod(f"SpecimenJar_Serpent_{k}", prev, p_, 0.013 * (1 - 0.5 * t) + 0.004, M["walnut"], bc, segs=8)
    prev = p_
sphere("SpecimenJar_SerpentHead", (prev[0], prev[1], prev[2] + 0.015), 0.016, M["walnut"], bc, (1.4, 1.0, 0.8))
box("SpecimenJar_Label", (SJX - 0.05, SJY - 0.097, BTOP + 0.06), (SJX + 0.05, SJY - 0.093, BTOP + 0.12), M["note"], bc)
# the owl, on a turned stand, staring out over the room
def owl(name, loc, c):
    x, y, z = loc
    P = [lathe(f"{name}_Stand", [(0, 0), (0.09, 0), (0.09, 0.025), (0.03, 0.04), (0.025, 0.06), (0, 0.06)], (x, y, z), M["walnut"], c, 18),
         sphere(f"{name}_Body", (x, y, z + 0.17), 0.1, M["owl"], c, (0.9, 0.8, 1.2)),
         sphere(f"{name}_Breast", (x, y - 0.035, z + 0.16), 0.08, M["owl_pale"], c, (0.85, 0.6, 1.1)),
         sphere(f"{name}_Head", (x, y, z + 0.32), 0.075, M["owl"], c, (1.15, 0.9, 0.9))]
    for sx in (-1, 1):
        P.append(sphere(f"{name}_Wing_{sx}", (x + sx * 0.08, y + 0.01, z + 0.17), 0.08, M["owl"], c, (0.35, 0.8, 1.35)))
        P.append(sphere(f"{name}_Disc_{sx}", (x + sx * 0.034, y - 0.058, z + 0.325), 0.034, M["owl_pale"], c, (1.0, 0.4, 1.0)))
        P.append(sphere(f"{name}_Eye_{sx}", (x + sx * 0.034, y - 0.072, z + 0.327), 0.014, M["ebony"], c, (1.0, 0.5, 1.0), segs=(10, 6)))
        P.append(rod(f"{name}_Tuft_{sx}", (x + sx * 0.05, y - 0.01, z + 0.37), (x + sx * 0.075, y - 0.0, z + 0.43), 0.018, M["owl"], c, 0.003, 6))
        P.append(rod(f"{name}_Talon_{sx}", (x + sx * 0.03, y - 0.04, z + 0.075), (x + sx * 0.035, y - 0.07, z + 0.06), 0.008, M["ebony"], c, 0.003, 6))
    P.append(rod(f"{name}_Beak", (x, y - 0.07, z + 0.31), (x, y - 0.085, z + 0.285), 0.011, M["ebony"], c, 0.002, 6))
    return join(name, P, loc)
owl("Owl", (5.02, D - 0.2, BTOP), bc)
enlarge("Owl", (5.02, D - 0.2, BTOP), 1.5)
enlarge("SpecimenJar", (SJX, SJY, BTOP), 1.45)
for tag, a, b in [("L", 0.32, 0.85), ("R", 5.55, 6.05)]:
    box(f"WallpaperStrip_{tag}", (a, D - 0.012, 0.18), (b, D, H - 0.25), M["damask"], bc)
# The Devil's-foot root, pressed and framed, on the left strip; the dancing men, pinned up on
# the right strip.
framed("Botanical_Devil", "devilsfoot", bc, "N", 0.445, 0.735, 2.25, 2.85, border=0.04)
dm = art("Paper_Dancing", "dancing", (5.6, D - 0.016, 1.95), (6.02, D - 0.012, 2.25), bc, FACE_S, frame=M["paper"])
sphere("Paper_Dancing_Pin", (5.81, D - 0.02, 2.23), 0.008, M["brass"], bc)

# ================================================================= WINDOW + curtain
wn = C["04_Window"]
fr = prism("Window_Frame", arch_outline(WY0, WY1, WZ0, WZS), W + 0.02, W + 0.1, M["frame"], wn)
boolean(fr, prism("cut", arch_outline(WY0 + 0.07, WY1 - 0.07, WZ0 + 0.07, WZS), W, W + 0.2, M["frame"], wn))
box("Window_Mullion", (W + 0.04, 2.88, WZ0), (W + 0.08, 2.92, WZS + 0.7), M["frame"], wn)
for z in (1.75, 2.85, 3.95, WZS):
    box(f"Window_Transom_{z}", (W + 0.04, WY0, z - 0.02), (W + 0.08, WY1, z + 0.02), M["frame"], wn)
box("Window_Sill", (W - 0.12, WY0 - 0.08, WZ0 - 0.05), (W + 0.05, WY1 + 0.08, WZ0), M["trim"], wn)

curtain_x("Curtain_N", WY1 - 0.15, WY1 + 0.75, WZS + 0.95, W - 0.03, M["curtain"], wn)
curtain_x("Curtain_S", WY0 - 0.35, WY0 + 0.05, WZS + 0.95, W - 0.03, M["curtain"], wn, folds=3, amp=0.05)
box("Curtain_Rod", (W - 0.14, WY0 - 0.5, WZS + 0.95), (W - 0.1, WY1 + 0.9, WZS + 0.99), M["ebony"], wn)

# ---- the corner window (east wall, south) and its curtains
ef = prism("WindowE2_Frame", arch_outline(EY0, EY1, EZ0, EZS), W + 0.02, W + 0.1, M["frame"], wn)
boolean(ef, prism("cut", arch_outline(EY0 + 0.07, EY1 - 0.07, EZ0 + 0.07, EZS), W, W + 0.2, M["frame"], wn))
box("WindowE2_Mullion", (W + 0.04, (EY0 + EY1) / 2 - 0.02, EZ0), (W + 0.08, (EY0 + EY1) / 2 + 0.02, EZS + 0.55), M["frame"], wn)
for z in (2.6, 3.6, EZS):
    box(f"WindowE2_Transom_{z}", (W + 0.04, EY0, z - 0.02), (W + 0.08, EY1, z + 0.02), M["frame"], wn)
box("WindowE2_Sill", (W - 0.12, EY0 - 0.08, EZ0 - 0.05), (W + 0.05, EY1 + 0.08, EZ0), M["trim"], wn)
curtain_x("CurtainE2_N", EY1 - 0.08, EY1 + 0.42, EZS + 0.9, W - 0.03, M["curtain"], wn, folds=4, amp=0.05)
curtain_x("CurtainE2_S", EY0 - 0.25, EY0 + 0.06, EZS + 0.9, W - 0.03, M["curtain"], wn, folds=3, amp=0.04)
box("CurtainE2_Rod", (W - 0.14, EY0 - 0.28, EZS + 0.9), (W - 0.1, EY1 + 0.5, EZS + 0.94), M["ebony"], wn)

# ---- the south window (looking over the roofs) and its curtains
sf = slab_xz("WindowS_Frame", arch_outline(SX0, SX1, SZ0, SZS), S - 0.1, S - 0.02, M["frame"], wn)
boolean(sf, slab_xz("cut", arch_outline(SX0 + 0.07, SX1 - 0.07, SZ0 + 0.07, SZS), S - 0.2, S + 0.05, M["frame"], wn))
box("WindowS_Mullion", ((SX0 + SX1) / 2 - 0.02, S - 0.08, SZ0), ((SX0 + SX1) / 2 + 0.02, S - 0.04, SZS + 0.6), M["frame"], wn)
for z in (2.6, 3.6, SZS):     # high enough to look out beneath
    box(f"WindowS_Transom_{z}", (SX0, S - 0.08, z - 0.02), (SX1, S - 0.04, z + 0.02), M["frame"], wn)
box("WindowS_Sill", (SX0 - 0.08, S - 0.05, SZ0 - 0.05), (SX1 + 0.08, S + 0.12, SZ0), M["trim"], wn)

curtain_y("CurtainS_W", SX0 - 0.55, SX0 + 0.08, SZS + 0.9, S + 0.03, M["curtain"], wn)
curtain_y("CurtainS_E", SX1 - 0.08, SX1 + 0.5, SZS + 0.9, S + 0.03, M["curtain"], wn, folds=4)
box("CurtainS_Rod", (SX0 - 0.7, S + 0.1, SZS + 0.9), (SX1 + 0.7, S + 0.14, SZS + 0.94), M["ebony"], wn)

# ---- the door: six panels, a brass knob, an architrave, and a dark landing behind the fanlight
dr = C["01_Shell"]
box("Door_Leaf", (DX0, S - 0.09, 0), (DX1, S - 0.05, DZ), M["walnut"], dr)
for i, (zz0, zz1) in enumerate([(0.15, 0.95), (1.1, 1.9), (2.05, 2.85)]):
    for j, (xx0, xx1) in enumerate([(DX0 + 0.1, (DX0 + DX1) / 2 - 0.05), ((DX0 + DX1) / 2 + 0.05, DX1 - 0.1)]):
        box(f"Door_Panel_{i}_{j}", (xx0, S - 0.05, zz0), (xx1, S - 0.035, zz1), M["walnut"], dr, 0.006)
sphere("Door_Knob", (DX1 - 0.12, S - 0.02, 1.05), 0.035, M["brass"], dr)
box("Door_Escutcheon", (DX1 - 0.135, S - 0.045, 0.93), (DX1 - 0.105, S - 0.04, 1.0), M["brass"], dr)
fl = slab_xz("Door_Fanlight", arch_outline(DX0, DX1, DZ - 0.05, DZ), S - 0.1, S - 0.07, M["frame"], dr)
boolean(fl, slab_xz("cut", arch_outline(DX0 + 0.05, DX1 - 0.05, DZ - 0.1, DZ), S - 0.2, S, M["frame"], dr))
for k in range(5):                                       # fanlight glazing bars, like a sunburst
    a = math.pi * (k + 1) / 6
    bar = box(f"Door_Fan_Bar_{k}", (-0.01, -0.012, 0), (0.01, 0.012, 0.52), M["frame"], dr)
    bar.location = ((DX0 + DX1) / 2, S - 0.085, DZ); bar.rotation_euler = (0, math.pi / 2 - a, 0)
for nm, a, b in [("L", (DX0 - 0.14, S, 0), (DX0, S + 0.035, DZ + 0.6)), ("R", (DX1, S, 0), (DX1 + 0.14, S + 0.035, DZ + 0.6)),
                 ("T", (DX0 - 0.18, S, DZ + 0.6), (DX1 + 0.18, S + 0.05, DZ + 0.72))]:
    box(f"Door_Architrave_{nm}", a, b, M["trim"], dr, 0.008)
# the leaf, its panels and both knobs, joined and hinged on its west edge: the viewer swings it open
# when one first walks in from the landing (exported unbaked)
_door = [bpy.data.objects[n] for n in ["Door_Leaf", "Door_Knob", "Door_Escutcheon"] + [f"Door_Panel_{i}_{j}" for i in range(3) for j in range(2)]]
_door.append(sphere("Door_Knob_Out", (DX1 - 0.12, S - 0.12, 1.05), 0.035, M["brass"], dr))
for i, (zz0, zz1) in enumerate([(0.15, 0.95), (1.1, 1.9), (2.05, 2.85)]):
    for j, (xx0, xx1) in enumerate([(DX0 + 0.1, (DX0 + DX1) / 2 - 0.05), ((DX0 + DX1) / 2 + 0.05, DX1 - 0.1)]):
        _door.append(box(f"Door_PanelOut_{i}_{j}", (xx0, S - 0.105, zz0), (xx1, S - 0.09, zz1), M["walnut"], dr, 0.006))
door_leaf = join("StudyDoor", _door, (DX0 + 0.01, S - 0.07, 0))
for _c in list(door_leaf.users_collection):
    _c.objects.unlink(door_leaf)
C["Movables"].objects.link(door_leaf)

# ================================================================= FURNITURE
fu = C["08_Furniture"]
# Rug with border and fringe
RX0, RX1, RY0, RY1 = 1.0, 5.2, 0.45, 3.35
box("Rug", (RX0, RY0, 0), (RX1, RY1, 0.012), M["rug"], fu)
for nm, a, b in [("S", (RX0 + 0.08, RY0 + 0.08, 0.012), (RX1 - 0.08, RY0 + 0.1, 0.013)),
                 ("N", (RX0 + 0.08, RY1 - 0.1, 0.012), (RX1 - 0.08, RY1 - 0.08, 0.013)),
                 ("W", (RX0 + 0.08, RY0 + 0.08, 0.012), (RX0 + 0.1, RY1 - 0.08, 0.013)),
                 ("E", (RX1 - 0.1, RY0 + 0.08, 0.012), (RX1 - 0.08, RY1 - 0.08, 0.013))]:
    box(f"Rug_Border_{nm}", a, b, M["rug_border"], fu)
for x0, x1 in ((RX0 - 0.07, RX0), (RX1, RX1 + 0.07)):
    box(f"Rug_Fringe_{x0:.2f}", (x0, RY0 + 0.02, 0), (x1, RY1 - 0.02, 0.006), M["fringe"], fu)

# Thinking chair: a tall black wingback with an arched back, ear-like wings, rolled arms,
# clawed feet: tall and gothic, its back a pointed arch, tufted deep and crowned with finials.
ch = C["05_Station_ThinkingChair"]
CHX, CHY = 1.0, 3.55         # by the fire, in the corner between the hall door and the bookcase
# pale tufted upholstery, as in the plate, so the chair stands out light against the dark bookcase
CHAIR_UP = mat("chair_upholstery", 0.66)
chair_parts = []
chair_parts.append(soft(box("Chair_Seat", (-0.4, -0.36, 0.17), (0.4, 0.42, 0.47), CHAIR_UP, ch, 0.05, 2), 1))
chair_parts.append(soft(box("Chair_Cushion", (-0.31, -0.42, 0.47), (0.31, 0.3, 0.6), CHAIR_UP, ch, 0.06, 2)))
BACK_R, BACK_SPRING = 0.43, 1.2
def lancet(x):
    """A pointed (equilateral) arch: each side an arc of radius 2R struck from the opposite spring."""
    return BACK_SPRING + math.sqrt(max((2 * BACK_R) ** 2 - (abs(x) + BACK_R) ** 2, 0.0))
APEX = lancet(0)
back_outline = [(-BACK_R, 0.45), (BACK_R, 0.45)] + [(BACK_R - k * BACK_R / 16, lancet(BACK_R - k * BACK_R / 16)) for k in range(17)] \
             + [(-k * BACK_R / 16, lancet(k * BACK_R / 16)) for k in range(1, 17)]
back = slab_xz("Chair_Back", back_outline, 0.3, 0.48, CHAIR_UP, ch)
b_ = back.modifiers.new("Bevel", "BEVEL"); b_.width = 0.04; b_.segments = 3; b_.limit_method = "ANGLE"
chair_parts.append(back)
for sx in (-1, 1):
    ear = [(0.42, 1.66), (0.24, 1.6), (0.04, 1.44), (-0.12, 1.18), (-0.17, 0.92), (-0.1, 0.74), (0.0, 0.66), (0.42, 0.66)]
    wing = prism(f"Chair_Wing_{sx}", ear, 0.36 * sx - 0.055, 0.36 * sx + 0.055, CHAIR_UP, ch)
    bw = wing.modifiers.new("Bevel", "BEVEL"); bw.width = 0.035; bw.segments = 3; bw.limit_method = "ANGLE"
    chair_parts.append(wing)
    chair_parts.append(soft(box(f"Chair_ArmPanel_{sx}", (0.4 * sx - 0.07, -0.38, 0.17), (0.4 * sx + 0.07, 0.36, 0.64), CHAIR_UP, ch, 0.03, 2), 1))
    roll = cyl(f"Chair_ArmRoll_{sx}", (0.42 * sx, -0.44, 0.66), 0.085, 0.8, CHAIR_UP, ch, 20)
    roll.rotation_euler = (-math.pi / 2, 0, 0); chair_parts.append(roll)
    scroll = cyl(f"Chair_ArmScroll_{sx}", (0.42 * sx, -0.455, 0.66), 0.06, 0.02, M["ebony"], ch, 20)
    scroll.rotation_euler = (-math.pi / 2, 0, 0); chair_parts.append(scroll)
for i, (x, y) in enumerate([(-0.35, -0.3), (0.35, -0.3), (-0.35, 0.38), (0.35, 0.38)]):
    chair_parts.append(lathe(f"Chair_Claw_{i}", [(0, 0), (0.05, 0), (0.035, 0.04), (0.02, 0.1), (0.028, 0.17), (0, 0.17)], (x, y, 0), M["ebony"], ch, 10))
    for k in range(3):
        a_ = -math.pi / 2 + (k - 1) * 0.6
        cl = cyl(f"Chair_Talon_{i}_{k}", (x + 0.04 * math.cos(a_), y + 0.04 * math.sin(a_), 0.0), 0.013, 0.055, M["ebony"], ch, 8, 0.004)
        cl.rotation_euler = (math.cos(a_) * 0.9, -math.sin(a_) * 0.9, 0); chair_parts.append(cl)

def draped_throw(name, x0, x1, m, c):
    """A wool throw slung over the back: up the rear, over the arched top, down the front."""
    nu, nv = 18, 26
    me = bpy.data.meshes.new(name); bm = bmesh.new()
    grid = []
    for j in range(nv + 1):
        t = j / nv                                     # 0 behind the back -> 1 front hem
        row = []
        for i in range(nu + 1):
            u = i / nu
            x = x0 + (x1 - x0) * u
            top = back_top(x) + 0.03
            fold = 0.018 * math.sin(u * 9.0 + t * 3.0)
            if t < 0.35:                               # rear face, hanging down behind
                k = t / 0.35
                y, z = 0.5 + 0.02, top - (1 - k) * 0.42
            elif t < 0.5:                              # over the crest
                k = (t - 0.35) / 0.15
                y, z = 0.5 - k * 0.24, top + 0.025 * math.sin(k * math.pi)
            else:                                      # front, falling onto the seat back
                k = (t - 0.5) / 0.5
                y, z = 0.26 - k * 0.05, top - k * (top - 0.78) - 0.06 * k * k * (u - 0.5)
            row.append(bm.verts.new((x, y - fold * (t > 0.5), z)))
        grid.append(row)
    for j in range(nv):
        for i in range(nu):
            bm.faces.new((grid[j][i], grid[j][i + 1], grid[j + 1][i + 1], grid[j + 1][i]))
    bm.to_mesh(me); bm.free()
    for p in me.polygons: p.use_smooth = True
    o = new_obj(name, me, c, m)
    sm = o.modifiers.new("Solid", "SOLIDIFY"); sm.thickness = 0.02
    hem = [(v.x, v.y, v.z) for v in [Vector(co) for co in [(x0 + (x1 - x0) * i / 30, 0.0, 0.0) for i in range(31)]]]
    return o
# deep diamond tufting down the back, black piping round the arch, and turned finials, the tallest
# at the point of the arch
for row in range(9):
    z = 0.62 + row * 0.13
    for col in range(-3, 4):
        x = col * 0.11 + (0.055 if row % 2 else 0)
        if abs(x) < BACK_R - 0.06 and z < lancet(x) - 0.08:
            chair_parts.append(sphere(f"Chair_Tuft_{row}_{col}", (x, 0.296, z), 0.011, M["ebony"], ch, segs=(8, 6)))
for k in range(len(back_outline) - 2):
    a_, b_ = back_outline[k + 2], back_outline[k + 3] if k + 3 < len(back_outline) else back_outline[0]
    if a_[1] > 0.5 and b_[1] > 0.5:
        chair_parts.append(rod(f"Chair_Piping_{k}", (a_[0], 0.292, a_[1]), (b_[0], 0.292, b_[1]), 0.012, M["ebony"], ch, segs=6))
chair_parts.append(lathe("Chair_Finial", [(0, 0), (0.03, 0), (0.035, 0.03), (0.015, 0.06), (0.028, 0.1), (0.012, 0.14), (0.005, 0.26), (0, 0.27)],
                         (0, 0.39, APEX - 0.04), M["ebony"], ch, 12))
for sx in (-1, 1):
    chair_parts.append(lathe(f"Chair_EarFinial_{sx}", [(0, 0), (0.022, 0), (0.026, 0.025), (0.01, 0.05), (0.004, 0.14), (0, 0.15)],
                             (0.36 * sx, 0.4, 1.63), M["ebony"], ch, 10))
chair = empty("ThinkingChair", (CHX, CHY, 0), ch)
for p in chair_parts: p.parent = chair
chair.rotation_euler = (0, 0, math.radians(55))     # by the fire, turned to the room
# spindly tripod side table
st = empty("SideTable", (1.11, 2.74, 0), ch)       # at his right hand
for p in [cyl("SideTable_Top", (0, 0, 0.66), 0.17, 0.02, M["walnut"], ch, 24),
          lathe("SideTable_Column", [(0, 0.16), (0.02, 0.16), (0.03, 0.24), (0.012, 0.3), (0.012, 0.6), (0.022, 0.64), (0, 0.66)], (0, 0, 0), M["walnut"], ch, 12)]:
    p.parent = st
for k in range(3):
    a = k * 2 * math.pi / 3
    rod(f"SideTable_Leg_{k}", (0.015 * math.cos(a), 0.015 * math.sin(a), 0.2), (0.21 * math.cos(a), 0.21 * math.sin(a), 0.0),
        0.012, M["walnut"], ch, 0.007).parent = st

# on it, only a book and his pipe (no lamp: the fire is light enough to think by)
_bk = box("SideTable_Book", (1.02, 2.66, 0.68), (1.2, 2.9, 0.715), BOOKS[1], ch, 0.003); turn(_bk, (0, 0, 0.5))

floor_lamp("FloorLamp_Bookcase", (5.85, 4.3, 0), fu, 95)
# left cabinet with a table lamp, by the hall door
box("Cabinet_W", (0.0, 1.45, 0), (0.5, 2.45, 1.05), M["walnut"], fu, 0.01)
box("Cabinet_W_Top", (-0.0, 1.42, 1.05), (0.53, 2.48, 1.09), M["walnut"], fu, 0.01)
# a chest of four drawers, graduated, with turned brass knobs, a cock-bead round each, and a plinth
for k, (z0_, z1_) in enumerate([(0.12, 0.36), (0.39, 0.6), (0.63, 0.82), (0.85, 1.01)]):
    box(f"Cabinet_W_Drawer_{k}", (0.5, 1.5, z0_), (0.52, 2.4, z1_), M["walnut"], fu, 0.004)
    box(f"Cabinet_W_Bead_{k}", (0.52, 1.52, z0_ + 0.02), (0.523, 2.38, z1_ - 0.02), M["ebony"], fu)
    box(f"Cabinet_W_BeadIn_{k}", (0.52, 1.535, z0_ + 0.035), (0.526, 2.365, z1_ - 0.035), M["walnut"], fu)
    for y_ in (1.72, 2.18):
        sphere(f"Cabinet_W_Knob_{k}_{y_}", (0.545, y_, (z0_ + z1_) / 2), 0.018, M["brass"], fu)
        rod(f"Cabinet_W_KnobStem_{k}_{y_}", (0.52, y_, (z0_ + z1_) / 2), (0.535, y_, (z0_ + z1_) / 2), 0.008, M["brass"], fu)
    sphere(f"Cabinet_W_Keyhole_{k}", (0.528, 1.95, (z0_ + z1_) / 2 + 0.02), 0.007, M["soot"], fu)
box("Cabinet_W_Plinth", (0.0, 1.43, 0), (0.54, 2.47, 0.1), M["walnut"], fu, 0.006)
table_lamp("TableLamp_Cabinet", (0.26, 1.95, 1.09), fu, 45)

# Patterned side chair (balloon back) beside the right bookcase
side_chair("SideChair_Fleur", (4.75, 3.65, 0), 200, fu)

# The desk: a big pedestal desk against the east wall, centred between the two windows, under
# the Gloria Scott; buried in books, papers and correspondence
dk = C["06_Station_Desk"]
DKX, DKY = 5.92, 0.5                       # its centre; the top runs y -0.42..1.42, x 5.5..6.34
desk = empty("Desk", (DKX, DKY, 0), dk)
# pale wood, as in the plate: two pedestals of three drawers and a centre drawer, every front a raised
# panel in a moulded frame, with one round knob at its centre, all on a dark plinth
DW = mat("desk_oak", 0.72)
DWD = mat("desk_oak_shade", 0.5)                  # the frames' sunk margins, a tone down
parts = [box("Desk_Top", (-0.42, -0.92, 0.76), (0.42, 0.92, 0.8), DW, dk, 0.01),
         box("Desk_TopEdge", (-0.425, -0.925, 0.735), (0.425, 0.925, 0.76), DWD, dk, 0.006),
         box("Desk_Apron", (-0.38, -0.44, 0.62), (0.4, 0.44, 0.735), DW, dk),
         box("Desk_KneeBack", (0.3, -0.44, 0.06), (0.34, 0.44, 0.62), DWD, dk)]
def drawer(tag, y0, y1, z0, z1):
    # the drawer front, a sunk margin round it, and a raised panel standing proud inside the margin
    parts.append(box(f"Desk_Drawer_{tag}", (-0.408, y0, z0), (-0.4, y1, z1), DWD, dk, 0.002))
    m = 0.028
    parts.append(box(f"Desk_DrawerPanel_{tag}", (-0.416, y0 + m, z0 + m), (-0.406, y1 - m, z1 - m), DW, dk, 0.004))
    parts.append(lathe(f"Desk_Knob_{tag}", [(0, 0), (0.008, 0), (0.007, 0.012), (0.017, 0.022), (0.014, 0.032), (0, 0.034)],
                       (-0.414, (y0 + y1) / 2, (z0 + z1) / 2), M["brass"], dk, 14))
    parts[-1].rotation_euler = (0, math.radians(-90), 0)
for side, (y0_, y1_) in (("L", (-0.9, -0.44)), ("R", (0.44, 0.9))):
    parts.append(box(f"Desk_Pedestal_{side}", (-0.4, y0_, 0.08), (0.4, y1_, 0.735), DW, dk, 0.006))
    parts.append(box(f"Desk_Plinth_{side}", (-0.415, y0_ - 0.012, 0.0), (0.412, y1_ + 0.012, 0.08), M["ebony"], dk, 0.004))
    for k, (z0_, z1_) in enumerate([(0.11, 0.315), (0.335, 0.52), (0.54, 0.715)]):
        drawer(f"{side}{k}", y0_ + 0.025, y1_ - 0.025, z0_, z1_)
drawer("Apron", -0.4, 0.4, 0.635, 0.725)
for p in parts: p.parent = desk
side_chair("DeskChair", (5.24, 0.5, 0), 90, dk)    # faces the desk
DZ0 = 0.8                                           # the top of the desk

# The letter on the desk (the way into the game), in the clear space in front of the chair.
LETTER = (5.76, 0.5)          # centre, world x/y; 0.297 long (+x, away from the seat) x 0.21 wide
# two plain sheets under it, a little askew, the same tone as the page
LZ = DZ0 + 0.0027
for i, (dx, dy, r) in enumerate([(0.018, -0.022, 0.13), (-0.012, 0.016, -0.09)]):
    us = box(f"Paper_UnderLetter_{i}", (LETTER[0] + dx - 0.1485, LETTER[1] + dy - 0.105, DZ0 + 0.0013 * i),
             (LETTER[0] + dx + 0.1485, LETTER[1] + dy + 0.105, DZ0 + 0.0013 * i + 0.0012), M["paper"], C["09_Props"])
    turn(us, (0, 0, r))
gl = box("GameLetter", (LETTER[0] - 0.1485, LETTER[1] - 0.105, LZ), (LETTER[0] + 0.1485, LETTER[1] + 0.105, LZ + 0.0015), M["paper"], dk)
gl["atlas_rot"] = 1          # read from the chair: the top of the page points away (+x)
face_material(gl, M["letter"], FACE_UP)
# a candle under a glass hurricane shade at the back, and an oil lamp at the far corner
hurricane_candle("Desk_Candle", (6.22, 0.12, DZ0), dk, 12)
table_lamp("Desk_Lamp", (6.16, 1.22, DZ0), dk, 42, scale=0.85)
empty("GAME_LETTER", (LETTER[0], LETTER[1], LZ + 0.0016), dk)["size"] = [0.297, 0.21]

def sheet(name, x, y, z, rot, tilt=0.0):
    o = box(name, (x - 0.105, y - 0.1485, z), (x + 0.105, y + 0.1485, z + 0.0015), M["note"], C["09_Props"])
    turn(o, (tilt, 0, rot))
    face_material(o, M["paper"], lambda n: abs(n.z) < 0.5)
    return o

def on_rug(x, y):
    return 1.0 < x < 5.2 and 0.45 < y < 3.35

# ---- the mess: stacks of books leaning every way, an open book face down, another open on top,
# drifts of papers and letters, a rolled chart, the inkwell and quill, a jack of sealing wax
drng = random.Random(1887)
def desk_book(name, cx, cy, z, sx, sy, th, rot, tone, tilt=(0.0, 0.0)):
    o = box(name, (cx - sx / 2, cy - sy / 2, z), (cx + sx / 2, cy + sy / 2, z + th), BOOKS[tone], C["09_Props"], 0.003)
    turn(o, (tilt[0], tilt[1], rot))
    return o
def stack(tag, cx, cy, n, z=DZ0, big=1.0):
    for k in range(n):
        sx, sy = drng.uniform(0.17, 0.25) * big, drng.uniform(0.24, 0.33) * big
        th = drng.uniform(0.03, 0.07)
        desk_book(f"Desk_Books_{tag}_{k}", cx + drng.uniform(-0.025, 0.025), cy + drng.uniform(-0.025, 0.025),
                  z, sx, sy, th, drng.uniform(-0.35, 0.35), drng.randrange(7))
        z += th
    return z
top_a = stack("a", 6.12, -0.24, 6, big=1.1)          # a tall pile at the left back, by the candle
stack("b", 6.14, 0.42, 3)                    # a lower one at the back middle
top_b = stack("c", 5.66, -0.25, 3, big=0.95)  # by his left hand
stack("d", 6.14, 0.88, 4)                     # under the lamp's elbow
# one open, face down, across the corner of pile c (a tent)
for sx in (-1, 1):
    desk_book(f"Desk_Books_Tent_{sx}", 5.64, -0.25 + sx * 0.085, top_b + 0.035, 0.24, 0.17, 0.012, 0.25, 2, (sx * 0.42, 0.0))
# a big book lying open at his right hand, its pages fanned
OBX, OBY = 5.7, 1.02
desk_book("Desk_Books_Open_Cover", OBX, OBY, DZ0, 0.3, 0.46, 0.008, -0.18, 1)
for sx in (-1, 1):
    pg = box(f"Desk_Books_Open_Pages_{sx}", (OBX - 0.135, OBY + sx * 0.11 - 0.105, DZ0 + 0.008), (OBX + 0.135, OBY + sx * 0.11 + 0.105, DZ0 + 0.03), M["paper"], C["09_Props"], 0.004)
    turn(pg, (sx * 0.07, 0.0, -0.18))
# papers: loose sheets everywhere but on the letter, a few hanging off the front edge, letters with their envelopes
SHEETS = [(5.95, 0.18, 0.4), (6.0, 0.72, -0.6), (5.98, -0.02, 1.2), (6.06, 0.6, 0.1), (5.62, 0.1, -0.3),
          (5.58, 0.84, 0.7), (6.2, 0.2, 1.4), (5.9, 1.3, -0.9), (6.22, 0.75, 0.25), (5.55, -0.36, 0.95)]
for i, (x, y, r) in enumerate(SHEETS):
    if abs(x - LETTER[0]) < 0.24 and abs(y - LETTER[1]) < 0.2:
        continue
    sheet(f"Paper_Desk_{i}", x, y, DZ0 + 0.0018 * (i % 4 + 1), r + drng.uniform(-0.1, 0.1))
for i, (x, y) in enumerate([(5.5, 0.12), (5.47, 0.95)]):          # slipping over the front edge
    sheet(f"Paper_DeskEdge_{i}", x, y, DZ0 + 0.012, drng.uniform(-0.3, 0.3), 0.0)
for i, (x, y, r) in enumerate([(5.86, 0.02, 0.5), (6.03, 0.33, -1.1), (5.9, 0.85, 0.3)]):
    env = box(f"Paper_Envelope_{i}", (x - 0.06, y - 0.1, DZ0 + 0.009), (x + 0.06, y + 0.1, DZ0 + 0.012), M["paper"], C["09_Props"])
    turn(env, (0, 0, r))
for i, (x, y) in enumerate([(5.85, 1.3), (6.27, 0.3), (5.6, -0.1)]):
    ball = sphere(f"Crumple_Desk_{i}", (x, y, DZ0 + 0.045), 0.045, M["paper"], C["09_Props"])
    for v in ball.data.vertices:
        v.co *= drng.uniform(0.75, 1.2)
# a rolled chart, and its ribbon
rod("Paper_Roll", (6.0, -0.1, top_a + 0.035), (6.22, -0.42, top_a + 0.035), 0.035, M["paper"], C["09_Props"], 0.035, 14)
inkwell = lathe("Desk_Inkwell", [(0, 0), (0.035, 0), (0.038, 0.035), (0.016, 0.05), (0.012, 0.06), (0, 0.06)], (6.0, 0.98 - 0.4, DZ0), M["ebony"], dk, 14)
quill = rod("Desk_Quill", (6.0, 0.58, DZ0 + 0.03), (5.93, 0.72, DZ0 + 0.28), 0.0035, M["bone"], dk, 0.0012, 6)
for k in range(10):                       # the vane, feathering off the shaft
    t = 0.35 + k * 0.065
    px, py, pz = 6.0 - 0.07 * t, 0.58 + 0.14 * t, DZ0 + 0.03 + 0.25 * t
    rod(f"Desk_QuillVane_{k}", (px, py, pz), (px - 0.018, py + 0.016 - 0.004 * k, pz - 0.006), 0.0025, M["paper"], dk, 0.001, 4)
box("Desk_SealingWax", (5.66, 0.72, DZ0 + 0.003), (5.75, 0.735, DZ0 + 0.018), M["fleur"], C["09_Props"])
for i, (x, y) in enumerate([(4.62, 1.0), (4.85, 2.3), (5.35, 0.62), (4.42, 1.72), (5.95, 2.55),
                            (2.25, 1.05), (3.95, 0.85), (2.6, 2.45), (4.2, 2.25), (3.05, 0.7), (1.8, 2.9)]):
    sheet(f"Paper_Floor_{i}", x, y, 0.0125 if on_rug(x, y) else 0.001, random.uniform(-3.1, 3.1),
          random.uniform(-0.04, 0.04))
for i, (x, y) in enumerate([(4.75, 1.55), (5.5, 2.35), (2.85, 0.95), (4.05, 2.55)]):
    ball = sphere(f"Crumple_{i}", (x, y, 0.06), 0.055, M["paper"], C["09_Props"])
    for v in ball.data.vertices:
        v.co *= random.uniform(0.75, 1.2)
    ball.location.z = 0.05 + (0.012 if on_rug(x, y) else 0)

# Centre table with the puzzle box
pb = C["07_Station_PuzzleBox"]
tbl = empty("CentreTable", (3.2, 1.65, 0), pb)
parts = [box("CentreTable_Top", (-0.8, -0.42, 0.56), (0.8, 0.42, 0.6), M["walnut"], pb, 0.012),
         box("CentreTable_Apron", (-0.74, -0.36, 0.5), (0.74, 0.36, 0.56), M["walnut"], pb)]
for i, (x, y, fat) in enumerate([(-0.7, -0.33, 1.0), (0.7, -0.33, 1.6), (-0.7, 0.33, 1.0), (0.7, 0.33, 1.0)]):
    parts.append(turned_leg(f"CentreTable_Leg_{i}", (x, y, 0), 0.5, M["walnut"], pb, fat))
for p in parts: p.parent = tbl
BX, BY, BZ = 3.25, 1.68, 0.6
boxo = box("PuzzleBox_HERO", (BX - 0.31, BY - 0.12, BZ), (BX + 0.31, BY + 0.12, BZ + 0.2), M["box"], pb, 0.012, 3)
bpy.context.view_layer.objects.active = boxo
bpy.ops.object.modifier_apply(modifier="Bevel")
face_material(boxo, M["box_front"], lambda n: n.y < -0.95)
face_material(boxo, M["box_top"], lambda n: n.z > 0.95)
nt = turn(box("Note", (2.55, 1.45, 0.6), (2.8, 1.72, 0.602), M["note"], pb), (0, 0, 0.12))
face_material(nt, M["paper"], lambda n: abs(n.z) < 0.5)
# Bell jar with a small bird skeleton-ish bone (whimsy) on the desk side of the table
lathe("BellJar", [(0.0, 0.0), (0.07, 0.0), (0.07, 0.14), (0.06, 0.18), (0.03, 0.2), (0.012, 0.21), (0.015, 0.235), (0, 0.24)],
      (3.9, 1.93, 0.6), M["glass"], pb, 20)
lathe("BellJar_Base", [(0, 0), (0.085, 0), (0.085, 0.02), (0, 0.02)], (3.9, 1.93, 0.6), M["ebony"], pb, 20)
# and the rest of what is on the table: his second violin and a bow across it, a book lying open,
# a skull, a round flask with something in it, a bottle of ink, and the lens
TZ_ = 0.6
violin("Table_Fiddle", (2.68, 1.92, TZ_ + 0.016), (0, 0, math.radians(-84)), pb)
violin_bow("Table_Fiddle_Bow", (2.47, 1.71, TZ_ + 0.008), (3.08, 2.03, TZ_ + 0.03), pb)
OBX_, OBY_ = 3.27, 1.4
desk_cover = box("Table_Book_Cover", (OBX_ - 0.16, OBY_ - 0.11, TZ_), (OBX_ + 0.16, OBY_ + 0.11, TZ_ + 0.008), BOOKS[1], pb, 0.003)
turn(desk_cover, (0, 0, 0.08))
for sx in (-1, 1):
    pg_ = box(f"Table_Book_Pages_{sx}", (OBX_ + sx * 0.077 - 0.072, OBY_ - 0.1, TZ_ + 0.008), (OBX_ + sx * 0.077 + 0.072, OBY_ + 0.1, TZ_ + 0.026), M["note"], pb, 0.004)
    turn(pg_, (0, -sx * 0.08, 0.08))
    face_material(pg_, M["paper"], lambda n: n.z < 0.9)
skull("Skull_Table", (3.76, 1.64, TZ_), (0, 0, math.radians(28)), pb)
sphere("Table_Flask", (3.57, 1.95, TZ_ + 0.06), 0.06, M["glass"], pb)
sphere("Table_Flask_Liquor", (3.57, 1.95, TZ_ + 0.045), 0.048, M["log"], pb, (1, 1, 0.6))
rod("Table_Flask_Neck", (3.57, 1.95, TZ_ + 0.11), (3.57, 1.95, TZ_ + 0.2), 0.014, M["glass"], pb)
cyl("Table_Flask_Cork", (3.57, 1.95, TZ_ + 0.195), 0.015, 0.02, M["walnut"], pb, 10)
lathe("Table_InkBottle", [(0, 0), (0.03, 0), (0.032, 0.05), (0.014, 0.065), (0.012, 0.08), (0, 0.08)], (3.94, 1.4, TZ_), M["ebony"], pb, 14)
lathe("Table_Lens_Rim", [(0.042, 0), (0.05, 0), (0.05, 0.008), (0.042, 0.008)], (3.6, 1.38, TZ_ + 0.003), M["brass"], pb, 24)
cyl("Table_Lens_Glass", (3.6, 1.38, TZ_ + 0.004), 0.042, 0.003, M["glass"], pb, 24)
rod("Table_Lens_Handle", (3.645, 1.345, TZ_ + 0.008), (3.76, 1.27, TZ_ + 0.012), 0.009, M["ebony"], pb)
# a candle in a glass beside the box, out until one comes to look at the box: then the viewer lights it
# (its flame is exported unbaked, and its light is drawn live)
lathe("BoxLamp_Stick", [(0, 0), (0.07, 0), (0.072, 0.012), (0.03, 0.03), (0.016, 0.06), (0.014, 0.2), (0.024, 0.22), (0.03, 0.235), (0, 0.235)],
      (2.72, 1.4, 0.6), M["brass"], pb, 18)
hurricane_candle("BoxLamp", (2.72, 1.4, 0.835), pb, 0)
bpy.data.objects.remove(bpy.data.objects["BoxLamp_Light"], do_unlink=True)
_fl = bpy.data.objects["BoxLamp_Flame"]
for _c in list(_fl.users_collection):
    _c.objects.unlink(_fl)
C["Movables"].objects.link(_fl)

# ================================================================= THE REST OF THE ROOM
fu2 = C["08_Furniture"]
pr = C["09_Props"]

# ---- the chemical corner (west wall, south): an acid-scarred deal table, retorts and a rack of
# test tubes, a high stool, and above it the patriotic V.R. done in bullet-pocks
CT = (0.05, -2.35, 0.85, -0.75)
box("ChemTable_Top", (CT[0], CT[1], 0.8), (CT[2], CT[3], 0.84), M["deal"], fu2, 0.005)
for i, (x, y) in enumerate([(CT[0] + 0.06, CT[1] + 0.06), (CT[2] - 0.06, CT[1] + 0.06), (CT[0] + 0.06, CT[3] - 0.06), (CT[2] - 0.06, CT[3] - 0.06)]):
    turned_leg(f"ChemTable_Leg_{i}", (x, y, 0), 0.8, M["walnut"], fu2)
for k, (x, y, r_) in enumerate([(0.45, -1.1, 0.06), (0.2, -0.95, 0.03), (0.6, -1.9, 0.045)]):   # acid scars
    cyl(f"ChemTable_Stain_{k}", (x, y, 0.8401), r_, 0.001, M["soot"], pr, 16)
# a retort on its stand over a spirit lamp, its neck running down to a receiver; a rack of stoppered
# vials of this and that; a beaker with its stirring rod; a mortar and pestle; an open notebook
TZ = 0.84
box("Chem_StandBase", (0.33, -1.76, TZ), (0.53, -1.6, TZ + 0.014), M["iron"], pr, 0.003)
rod("Chem_StandRod", (0.36, -1.68, TZ + 0.014), (0.36, -1.68, TZ + 0.62), 0.006, M["iron"], pr)
lathe("Chem_StandRing", [(0.058, -0.004), (0.066, -0.004), (0.066, 0.004), (0.058, 0.004)], (0.46, -1.5, TZ + 0.2), M["iron"], pr, 24)
rod("Chem_StandArm", (0.36, -1.68, TZ + 0.2), (0.43, -1.55, TZ + 0.2), 0.005, M["iron"], pr)
lathe("Chem_SpiritLamp", [(0, 0), (0.04, 0), (0.045, 0.03), (0.03, 0.06), (0.012, 0.07), (0.012, 0.085), (0, 0.085)], (0.46, -1.5, TZ), M["glass"], pr, 16)
cyl("Chem_SpiritBrass", (0.46, -1.5, TZ + 0.07), 0.014, 0.02, M["brass"], pr, 10)
flame_tongue("Chem_SpiritFlame", (0.46, -1.5, TZ + 0.092), 0.04, 0.008, pr)
point_light("Chem_SpiritLight", (0.46, -1.5, TZ + 0.11), 4, 0.01, (0.85, 0.9, 1.0))
sphere("Chem_Retort", (0.46, -1.5, TZ + 0.26), 0.062, M["glass"], pr)
sphere("Chem_RetortLiquor", (0.46, -1.5, TZ + 0.235), 0.045, M["log"], pr, (1, 1, 0.55))
rod("Chem_RetortNeck", (0.47, -1.46, TZ + 0.31), (0.56, -1.05, TZ + 0.17), 0.016, M["glass"], pr, 0.007)
lathe("Chem_Receiver", [(0, 0), (0.03, 0), (0.05, 0.03), (0.045, 0.07), (0.016, 0.1), (0.014, 0.14), (0, 0.14)], (0.57, -1.02, TZ), M["glass"], pr, 18)
cyl("Chem_ReceiverDraught", (0.57, -1.02, TZ + 0.004), 0.04, 0.035, M["log"], pr, 14)
box("Chem_Rack", (0.12, -2.24, TZ), (0.27, -1.86, TZ + 0.02), M["walnut"], pr, 0.003)
box("Chem_RackTop", (0.12, -2.24, TZ + 0.09), (0.27, -1.86, TZ + 0.105), M["walnut"], pr, 0.003)
for e_ in (-2.23, -1.88):
    box(f"Chem_RackEnd_{e_}", (0.12, e_ - 0.01, TZ), (0.27, e_ + 0.01, TZ + 0.105), M["walnut"], pr)
for k in range(8):
    y = -2.2 + k * 0.042
    cyl(f"Chem_Vial_{k}", (0.195, y, TZ + 0.022), 0.01, 0.16, M["glass"], pr, 10)
    cyl(f"Chem_VialLiquor_{k}", (0.195, y, TZ + 0.025), 0.0078, 0.03 + 0.012 * ((k * 5) % 7), BOOKS[(k * 3) % 5], pr, 8)
    if k % 3 != 1:
        cyl(f"Chem_VialCork_{k}", (0.195, y, TZ + 0.175), 0.0085, 0.018, M["walnut"], pr, 8)
lathe("Chem_Beaker", [(0, 0), (0.036, 0), (0.036, 0.09), (0.04, 0.095), (0, 0.095)], (0.66, -1.32, TZ), M["glass"], pr, 18)
cyl("Chem_BeakerLiquor", (0.66, -1.32, TZ + 0.003), 0.032, 0.045, BOOKS[1], pr, 14)
rod("Chem_StirringRod", (0.655, -1.33, TZ + 0.01), (0.69, -1.29, TZ + 0.16), 0.003, M["glass"], pr)
lathe("Chem_Mortar", [(0, 0), (0.05, 0), (0.06, 0.04), (0.055, 0.05), (0.045, 0.02), (0, 0.015)], (0.6, -2.1, TZ), M["china"], pr, 18)
rod("Chem_Pestle", (0.6, -2.09, TZ + 0.02), (0.66, -2.02, TZ + 0.12), 0.01, M["china"], pr, 0.014)
for k, (y0_, y1_) in enumerate([(-0.98, -0.84), (-0.84, -0.7)]):
    box(f"Chem_Notebook_{k}", (0.5, y0_, TZ), (0.72, y1_ - 0.004, TZ + 0.006 + 0.002 * k), M["note"], pr)
lathe("Chem_Stool", [(0, 0), (0.17, 0), (0.17, 0.035), (0, 0.035)], (1.05, -1.45, 0.72), M["walnut"], fu2, 20)
stool_feet = []
for k in range(3):
    a = k * 2 * math.pi / 3
    top, foot = (1.05 + 0.12 * math.cos(a), -1.45 + 0.12 * math.sin(a), 0.72), (1.05 + 0.2 * math.cos(a), -1.45 + 0.2 * math.sin(a), 0.0)
    rod(f"Chem_Stool_Leg_{k}", foot, top, 0.014, M["walnut"], fu2, 0.011)
    stool_feet.append(Vector(foot) * 0.7 + Vector(top) * 0.3)
for k in range(3):
    rod(f"Chem_Stool_Ring_{k}", stool_feet[k], stool_feet[(k + 1) % 3], 0.007, M["walnut"], fu2)
box("Chem_Shelf", (0, -2.3, 1.25), (0.22, -0.8, 1.28), M["walnut"], fu2)
for k in range(7):   # reagent bottles: glass, their contents, a stopper and a paper label
    y = -2.18 + k * 0.2
    h_ = 0.1 + 0.03 * (k % 3)
    lathe(f"Chem_Bottle_{k}", [(0, 0), (0.035, 0), (0.035, h_), (0.014, h_ + 0.03), (0.013, h_ + 0.045), (0, h_ + 0.045)], (0.1, y, 1.28), M["glass"], pr, 14)
    cyl(f"Chem_BottleLiquor_{k}", (0.1, y, 1.283), 0.031, h_ * (0.45 + 0.1 * (k % 4)), BOOKS[(k * 2) % 5], pr, 12)
    lathe(f"Chem_Stopper_{k}", [(0, 0), (0.011, 0), (0.016, 0.012), (0, 0.02)], (0.1, y, 1.28 + h_ + 0.045), M["glass"], pr, 10)
    box(f"Chem_Label_{k}", (0.134, y - 0.02, 1.3), (0.137, y + 0.02, 1.33), M["note"], pr)
framed("Chart_Chem", "chemplate", pr, "W", -2.02, -0.98, 1.56, 2.36)

# ---- the moor, on the west wall above the cabinet, by the hall door
framed("Map_Dartmoor", "dartmoor", pr, "W", 1.53, 2.41, 1.8, 2.44)     # over the cabinet

# ---- by the door: a coat-stand with the Inverness and the travelling cap, and a stick-stand
cs = (0.42, S + 0.38)
lathe("CoatStand", [(0, 0), (0.2, 0), (0.18, 0.04), (0.03, 0.08), (0.025, 1.85), (0.04, 1.88), (0.02, 1.95), (0, 1.97)], (cs[0], cs[1], 0), M["ebony"], fu2, 16)
for k in range(4):
    a = k * math.pi / 2 + 0.4
    hk = cyl(f"CoatStand_Hook_{k}", (cs[0] + 0.03 * math.cos(a), cs[1] + 0.03 * math.sin(a), 1.75), 0.01, 0.16, M["ebony"], fu2, 6)
    hk.rotation_euler = (-math.sin(a) * 0.9, math.cos(a) * 0.9, 0)
lathe("CoatStand_Cape", [(0, 0), (0.33, 0), (0.3, 0.2), (0.24, 0.55), (0.12, 0.8), (0.06, 0.86), (0, 0.86)], (cs[0] + 0.04, cs[1] + 0.06, 0.92), M["curtain"], pr, 24)
lathe("CoatStand_Cap", [(0, 0), (0.11, 0), (0.115, 0.03), (0.1, 0.08), (0.06, 0.12), (0, 0.13)], (cs[0] - 0.02, cs[1] + 0.02, 1.9), M["fleur"], pr, 20)
for sx in (-1, 1):                                        # fore-and-aft peaks
    pk = sphere(f"CoatStand_Cap_Peak_{sx}", (cs[0] - 0.02 + 0.11 * sx, cs[1] + 0.02, 1.91), 0.06, M["fleur"], pr, (0.9, 1.0, 0.2))
lathe("StickStand", [(0, 0), (0.12, 0), (0.13, 0.55), (0.12, 0.56), (0, 0.56)], (0.42, S + 0.95, 0), M["china"], fu2, 20)
for k, (dx, dy, l) in enumerate([(0.03, 0.02, 0.95), (-0.04, -0.01, 0.9), (0.0, 0.05, 0.98)]):
    st_ = cyl(f"StickStand_Stick_{k}", (0.42 + dx, S + 0.95 + dy, 0.05), 0.012, l, M["ebony"], pr, 8)
    st_.rotation_euler = (dy * 3, -dx * 3, 0)

# ---- a tall, thin long-case clock, stopped at a quarter past four
CKX = 2.65
box("Clock_Base", (CKX - 0.26, S, 0), (CKX + 0.26, S + 0.36, 0.55), M["ebony"], fu2, 0.01)
box("Clock_Trunk", (CKX - 0.18, S, 0.55), (CKX + 0.18, S + 0.3, 1.7), M["ebony"], fu2, 0.01)
box("Clock_Hood", (CKX - 0.25, S, 1.7), (CKX + 0.25, S + 0.36, 2.25), M["ebony"], fu2, 0.01)
art("Clock_Dial", "clockface", (CKX - 0.19, S + 0.36, 1.79), (CKX + 0.19, S + 0.365, 2.17), fu2, FACE_N, frame=M["ebony"])
prism("Clock_Pediment", [(S, 2.25), (S + 0.36, 2.25), (S + 0.36, 2.35), (S, 2.35)], CKX - 0.27, CKX + 0.27, M["ebony"], fu2)
for sx in (-1, 0, 1):
    sphere(f"Clock_Finial_{sx}", (CKX + 0.22 * sx, S + 0.18, 2.42 + 0.06 * (sx == 0)), 0.04, M["brass"], fu2)
box("Clock_Door", (CKX - 0.12, S + 0.3, 0.75), (CKX + 0.12, S + 0.31, 1.55), M["walnut"], fu2, 0.004)

# ---- the settee under the south window, with the violin and its bow left on it
SOX0, SOX1 = 3.35, 5.25
so_ = [soft(box("Settee_Seat", (SOX0 + 0.12, S + 0.12, 0.22), (SOX1 - 0.12, S + 0.86, 0.48), M["fleur"], fu2, 0.05, 2), 1),
       soft(box("Settee_Cushion", (SOX0 + 0.16, S + 0.2, 0.48), (SOX1 - 0.16, S + 0.84, 0.56), M["fleur"], fu2, 0.05, 2), 1)]
back_outline = [(SOX0 + 0.1, 0.45), (SOX1 - 0.1, 0.45), (SOX1 - 0.1, 0.9)]
for i in range(1, 24):
    t = i / 24
    x = SOX1 - 0.1 - (SOX1 - SOX0 - 0.2) * t
    back_outline.append((x, 0.9 + 0.32 * math.sin(math.pi * t) ** 1.5 + 0.05 * math.sin(math.pi * t * 3) ** 2))
back_outline.append((SOX0 + 0.1, 0.9))
sb = slab_xz("Settee_Back", back_outline, S + 0.06, S + 0.24, M["fleur"], fu2)
bb = sb.modifiers.new("Bevel", "BEVEL"); bb.width = 0.04; bb.segments = 3; bb.limit_method = "ANGLE"
for sx, x in ((-1, SOX0 + 0.12), (1, SOX1 - 0.12)):
    ar = cyl(f"Settee_Arm_{sx}", (x, S + 0.1, 0.62), 0.12, 0.8, M["fleur"], fu2, 20)
    ar.rotation_euler = (-math.pi / 2, 0, 0)
    box(f"Settee_ArmPanel_{sx}", (x - 0.1, S + 0.1, 0.2), (x + 0.1, S + 0.88, 0.62), M["fleur"], fu2, 0.03)
for i, (x, y) in enumerate([(SOX0 + 0.1, S + 0.12), (SOX1 - 0.1, S + 0.12), (SOX0 + 0.1, S + 0.84), (SOX1 - 0.1, S + 0.84)]):
    lathe(f"Settee_Leg_{i}", [(0, 0), (0.025, 0), (0.035, 0.08), (0.03, 0.2), (0, 0.22)], (x, y, 0), M["ebony"], fu2, 12)
# a little round table at its east end (to the left of it, as one looks at it), with a cup,
# an ashtray of dottles and a book on the shelf below
STX, STY = 5.58, S + 0.4
cyl("SetteeTable_Top", (STX, STY, 0.6), 0.2, 0.025, M["walnut"], fu2, 24)
cyl("SetteeTable_Shelf", (STX, STY, 0.22), 0.14, 0.015, M["walnut"], fu2, 20)
lathe("SetteeTable_Column", [(0, 0.12), (0.025, 0.12), (0.035, 0.2), (0.014, 0.28), (0.014, 0.56), (0.026, 0.6), (0, 0.6)], (STX, STY, 0), M["walnut"], fu2, 12)
for k in range(3):
    a_ = k * 2 * math.pi / 3 + 0.3
    rod(f"SetteeTable_Leg_{k}", (STX + 0.018 * math.cos(a_), STY + 0.018 * math.sin(a_), 0.16), (STX + 0.22 * math.cos(a_), STY + 0.22 * math.sin(a_), 0.0),
        0.012, M["walnut"], fu2, 0.007)
lathe("SetteeTable_Ashtray", [(0, 0), (0.06, 0), (0.065, 0.02), (0.05, 0.022), (0.048, 0.008), (0, 0.008)], (STX - 0.07, STY + 0.06, 0.625), M["brass"], pr, 16)
lathe("SetteeTable_Cup", [(0, 0), (0.025, 0), (0.04, 0.05), (0.042, 0.065), (0, 0.065)], (STX + 0.08, STY - 0.04, 0.635), M["china"], pr, 14)
lathe("SetteeTable_Saucer", [(0, 0), (0.065, 0), (0.07, 0.01), (0, 0.01)], (STX + 0.08, STY - 0.04, 0.625), M["china"], pr, 16)
_bk2 = box("SetteeTable_Book", (STX - 0.1, STY - 0.14, 0.235), (STX + 0.1, STY + 0.1, 0.27), BOOKS[3], pr, 0.003); turn(_bk2, (0, 0, -0.4))

# the violin and bow are exported whole (unbaked): taken up when he plays, laid back after
mv = C["Movables"]
violin("Violin", (4.1, S + 0.52, 0.575), (math.radians(2), math.radians(-6), math.radians(-78)), mv)
violin_bow("Violin_Bow", (3.72, S + 0.3, 0.57), (4.42, S + 0.74, 0.585), mv)


# ---- General Gordon and Henry Ward Beecher, on the south wall beside the window
framed("Portrait_Gordon", "portrait_gordon", pr, "S", 5.3, 5.62, 2.15, 2.57, border=0.03)
framed("Portrait_Beecher", "portrait_beecher", pr, "S", 5.82, 6.14, 2.15, 2.57, border=0.03)

# ---- the Gloria Scott, centred over the desk between the two windows
framed("Print_GloriaScott", "gloria", pr, "E", DKY - 0.5, DKY + 0.5, 1.8, 2.56, border=0.055)

# ---- the woman's photograph, propped on the desk, facing the chair
ph = art("Desk_Photo", "woman", (6.2, 0.62, 0.8), (6.212, 0.72, 0.939), pr, FACE_W)
turn(ph, (0, math.radians(-10), 0))
box("Desk_Photo_Strut", (6.22, 0.66, 0.8), (6.26, 0.68, 0.9), M["ebony"], pr)

# ---- a gasolier, unlit, hanging from the rose
gz = 3.6
cyl("Gasolier_Rod", (3.2, 0.9, gz + 0.3), 0.012, H - gz - 0.3, M["brass"], fu2, 8)
lathe("Gasolier_Body", [(0, 0), (0.05, 0), (0.09, 0.1), (0.06, 0.22), (0.03, 0.3), (0, 0.32)], (3.2, 0.9, gz), M["brass"], fu2, 16)
for k in range(4):
    a = k * math.pi / 2 + math.pi / 4
    ax, ay = 3.2 + 0.42 * math.cos(a), 0.9 + 0.42 * math.sin(a)
    arm = cyl(f"Gasolier_Arm_{k}", (3.2, 0.9, gz + 0.12), 0.01, 0.43, M["brass"], fu2, 6)
    arm.rotation_euler = (-math.sin(a) * math.pi / 2, math.cos(a) * math.pi / 2, 0)
    lathe(f"Gasolier_Globe_{k}", [(0, 0), (0.05, 0), (0.08, 0.08), (0.06, 0.16), (0.04, 0.18), (0, 0.18)], (ax, ay, gz + 0.12), M["glass"], fu2, 16)


# ================================================================= THE HALL, AND THE DINING ROOM BEYOND
# Through the doorway left of the chair: a long, narrow, papered hall with a runner down it, a hall
# table and its candle, a glass over it; at the far end the dining-room doors stand open on a table
# laid for six under a lit candelabrum.
hl = C["14_Hall"]
HX0, HX1, HW0, HW1, HH = -4.6, -0.15, -0.35, 1.45, 3.6          # hall interior: x, y, ceiling
box("Hall_Floor", (HX0 - 0.15, HW0 - 0.15, -0.05), (0.0, HW1 + 0.15, 0), M["floor"], hl)
box("Hall_Ceiling", (HX0 - 0.15, HW0 - 0.15, HH), (-0.15, HW1 + 0.15, HH + 0.1), M["ceiling"], hl)
box("Hall_WallS", (HX0 - 0.15, HW0 - 0.15, 0), (-0.15, HW0, HH), M["damask"], hl)
box("Hall_WallN", (HX0 - 0.15, HW1, 0), (-0.15, HW1 + 0.15, HH), M["damask"], hl)
for nm, y0_, y1_ in (("S", HW0, HW0 + 0.03), ("N", HW1 - 0.03, HW1)):
    box(f"Hall_Skirting_{nm}", (HX0, y0_, 0), (-0.15, y1_, 0.16), M["trim"], hl)
    box(f"Hall_Rail_{nm}", (HX0, y0_ if nm == "S" else y1_ - 0.025, 0.95), (-0.15, y0_ + 0.025 if nm == "S" else y1_, 1.0), M["walnut"], hl)
box("Hall_Runner", (HX0 + 0.1, HW0 + 0.45, 0), (-0.25, HW1 - 0.45, 0.008), M["rug"], hl)
# the dining-room end: a wall with a wide round-headed opening, double doors folded back
DY0, DY1, DZS = HW0 + 0.2, HW1 - 0.2, 2.2
endw = box("Hall_EndWall", (HX0 - 0.15, HW0 - 0.15, 0), (HX0, HW1 + 0.15, HH), M["damask"], hl)
boolean(endw, prism("cut", arch_outline(DY0, DY1, -0.1, DZS), HX0 - 0.3, HX0 + 0.1, M["damask"], hl))
for nm, y0_, y1_ in (("S", DY0 - 0.12, DY0), ("N", DY1, DY1 + 0.12)):
    box(f"Hall_EndArchitrave_{nm}", (HX0, y0_, 0), (HX0 + 0.035, y1_, DZS + 0.65), M["trim"], hl)
for sy, y_ in ((-1, DY0), (1, DY1)):
    lf = box(f"Hall_DiningDoor_{sy}", (-0.03, min(0, 0.6 * -sy), 0), (0.03, max(0, 0.6 * -sy), 2.6), M["walnut"], hl)
    lf.location = (HX0 - 0.1, y_, 0); lf.rotation_euler = (0, 0, sy * math.radians(-62))
# the hall side of the study's west wall, round the doorway, with its own architrave
ew = box("Hall_EastWall", (-0.17, HW0 - 0.15, 0), (-0.15, HW1 + 0.15, HH), M["damask"], hl)
boolean(ew, prism("cut", arch_outline(HY0, HY1, -0.1, HZS), -0.3, 0.1, M["damask"], hl))
for nm, a, b in [("L", (-0.205, HY0 - 0.14, 0), (-0.17, HY0, HZS + 0.68)), ("R", (-0.205, HY1, 0), (-0.17, HY1 + 0.14, HZS + 0.68)),
                 ("T", (-0.22, HY0 - 0.18, HZS + 0.68), (-0.17, HY1 + 0.18, HZS + 0.8))]:
    box(f"Hall_InnerArchitrave_{nm}", a, b, M["trim"], hl, 0.008)
for nm, y0_, y1_ in (("S", HW0, HY0 - 0.14), ("N", HY1 + 0.14, HW1)):
    box(f"Hall_EastSkirting_{nm}", (-0.2, y0_, 0), (-0.17, y1_, 0.16), M["trim"], hl)
# our own door, open and folded back against the hall's south wall
dl = box("Hall_StudyDoor", (-1.05, -0.03, 0), (0, 0.03, 2.4), M["walnut"], hl)
dl.location = (-0.15, HY0 + 0.02, 0); dl.rotation_euler = (0, 0, math.radians(14))
sphere("Hall_StudyDoor_Knob", (-1.06, HY0 - 0.17, 1.0), 0.03, M["brass"], hl)
for nm, a, b in [("L", (0, HY0 - 0.14, 0), (0.035, HY0, HZS + 0.68)), ("R", (0, HY1, 0), (0.035, HY1 + 0.14, HZS + 0.68)),
                 ("T", (0, HY0 - 0.18, HZS + 0.68), (0.05, HY1 + 0.18, HZS + 0.8))]:
    box(f"Hall_Architrave_{nm}", a, b, M["trim"], sh, 0.008)
# the hall table with a candlestick, a glass hung above it, prints on the opposite wall
box("Hall_Table", (-2.55, HW1 - 0.36, 0.78), (-1.45, HW1, 0.82), M["walnut"], hl, 0.006)
for i, x in enumerate((-2.5, -1.5)):
    for j, y in enumerate((HW1 - 0.32, HW1 - 0.04)):
        turned_leg(f"Hall_TableLeg_{i}{j}", (x, y, 0), 0.78, M["walnut"], hl)
hurricane_candle("Hall_Candle", (-1.75, HW1 - 0.18, 0.82), hl, 14)
lathe("Hall_Salver", [(0, 0), (0.12, 0), (0.13, 0.012), (0, 0.012)], (-2.2, HW1 - 0.2, 0.82), M["brass"], hl, 20)
# over it, Vernet's Shipwreck in Stormy Seas (his grandmother was the sister of Vernet, the French artist), in a deep frame
PX0, PX1, PZ0 = -2.66, -1.36, 1.2
PZ1 = PZ0 + (PX1 - PX0) / ATLAS["vernet"]["aspect"]
box("Hall_Painting_Frame", (PX0 - 0.1, HW1 - 0.06, PZ0 - 0.1), (PX1 + 0.1, HW1, PZ1 + 0.1), M["brass"], hl, 0.012, 3)      # a gilt frame
box("Hall_Painting_Slip", (PX0 - 0.025, HW1 - 0.066, PZ0 - 0.025), (PX1 + 0.025, HW1 - 0.06, PZ1 + 0.025), M["ebony"], hl)
art("Hall_Painting", "vernet", (PX0, HW1 - 0.072, PZ0), (PX1, HW1 - 0.064, PZ1), hl, FACE_S)
rod("Hall_Painting_Cord", (PX0 + 0.2, HW1 - 0.02, PZ1 + 0.09), ((PX0 + PX1) / 2, HW1 - 0.01, HH - 0.42), 0.004, M["brass"], hl)
rod("Hall_Painting_Cord2", (PX1 - 0.2, HW1 - 0.02, PZ1 + 0.09), ((PX0 + PX1) / 2, HW1 - 0.01, HH - 0.42), 0.004, M["brass"], hl)
box("Hall_PictureRail_N", (HX0, HW1 - 0.03, HH - 0.45), (-0.17, HW1, HH - 0.4), M["walnut"], hl)
for k, (cell, x0_) in enumerate((("rooftops", -3.7), ("gloria", -1.4))):
    box(f"Hall_Print_{k}_Frame", (x0_ - 0.04, HW0, 1.36), (x0_ + 0.76, HW0 + 0.03, 1.98), M["ebony"], hl, 0.004)
    art(f"Hall_Print_{k}", cell, (x0_, HW0 + 0.02, 1.4), (x0_ + 0.72, HW0 + 0.036, 1.94), hl, FACE_N)
# a gas sconce, turned low
lathe("Hall_Sconce", [(0, 0), (0.04, 0), (0.07, 0.08), (0.06, 0.15), (0, 0.16)], (-3.1, HW0 + 0.12, 2.05), M["lamp_glass"], hl, 12)
rod("Hall_Sconce_Arm", (-3.1, HW0, 2.0), (-3.1, HW0 + 0.12, 2.05), 0.01, M["brass"], hl)
point_light("Hall_Sconce_Flame", (-3.1, HW0 + 0.12, 2.12), 22, 0.05, (1.0, 0.75, 0.45))

# ---- the landing outside the study door: a gas jet, a runner, and the stair going down into the dark
LX0, LX1, LY0, LY1, LH = -1.6, 2.8, -4.4, S - T, 3.9
box("Landing_Floor", (0.35, LY0, -0.05), (LX1, LY1, 0), M["floor"], hl)
box("Landing_Threshold", (DX0 - 0.02, LY1 - 0.01, -0.05), (DX1 + 0.02, S + 0.02, 0.014), M["trim"], hl, 0.004)
box("Landing_Runner", (0.6, LY0 + 0.35, 0), (LX1 - 0.15, LY1 - 0.3, 0.008), M["rug"], hl)
box("Landing_Ceiling", (LX0, LY0 - 0.15, LH), (LX1 + 0.15, LY1, LH + 0.1), M["ceiling"], hl)
box("Landing_WallS", (LX0, LY0 - 0.15, -1.6), (LX1 + 0.15, LY0, LH), M["damask"], hl)
box("Landing_WallE", (LX1, LY0, 0), (LX1 + 0.15, LY1, LH), M["damask"], hl)
lw = box("Landing_WallN", (LX0, LY1 - 0.02, -1.6), (LX1, LY1, LH), M["damask"], hl)       # the study's wall, landing side
boolean(lw, slab_xz("cut", arch_outline(DX0, DX1, -0.1, DZ), LY1 - 0.2, LY1 + 0.1, M["damask"], hl))
for nm, a, b in [("L", (DX0 - 0.14, LY1 - 0.055, 0), (DX0, LY1 - 0.02, DZ + 0.6)), ("R", (DX1, LY1 - 0.055, 0), (DX1 + 0.14, LY1 - 0.02, DZ + 0.6)),
                 ("T", (DX0 - 0.18, LY1 - 0.07, DZ + 0.6), (DX1 + 0.18, LY1 - 0.02, DZ + 0.72))]:
    box(f"Landing_Architrave_{nm}", a, b, M["trim"], hl, 0.008)
for nm, a, b in [("N0", (0.35, LY1 - 0.05, 0), (DX0 - 0.14, LY1 - 0.02, 0.16)), ("N1", (DX1 + 0.14, LY1 - 0.05, 0), (LX1, LY1 - 0.02, 0.16)),
                 ("S", (0.35, LY0, 0), (LX1, LY0 + 0.03, 0.16)), ("E", (LX1 - 0.03, LY0, 0), (LX1, LY1, 0.16))]:
    box(f"Landing_Skirting_{nm}", a, b, M["trim"], hl)
# seventeen steps down, of which the first few show before the dark
for k in range(1, 7):
    box(f"Landing_Step_{k}", (0.35 - 0.27 * k, LY0, -1.6), (0.35 - 0.27 * (k - 1), LY1, -0.18 * k), M["walnut"], hl)
    box(f"Landing_Nosing_{k}", (0.35 - 0.27 * k - 0.02, LY0, -0.18 * k - 0.025), (0.35 - 0.27 * k + 0.02, LY1, -0.18 * k), M["trim"], hl)
box("Landing_StairDark", (LX0, LY0, -1.6), (LX0 + 0.1, LY1, LH), M["soot"], hl)
# the banister down the open side of the stair, from a turned newel at the landing's edge
lathe("Landing_Newel", [(0, 0), (0.06, 0), (0.06, 0.08), (0.04, 0.12), (0.035, 0.9), (0.05, 0.96), (0.03, 1.02), (0.04, 1.1), (0, 1.14)],
      (0.38, LY1 - 0.12, 0), M["walnut"], hl, 12)
rod("Landing_Rail", (0.38, LY1 - 0.12, 1.0), (0.35 - 0.27 * 6, LY1 - 0.12, 1.0 - 0.18 * 6 * 1.0), 0.03, M["walnut"], hl)
for k in range(1, 7):
    x_ = 0.35 - 0.27 * k + 0.13
    rod(f"Landing_Baluster_{k}", (x_, LY1 - 0.12, -0.18 * k), (x_, LY1 - 0.12, 1.0 - (0.38 - x_) * 0.18 / 0.27), 0.012, M["walnut"], hl)
# a gas jet on the east wall, turned low, and a hall chair
lathe("Landing_Jet", [(0, 0), (0.035, 0), (0.06, 0.07), (0.05, 0.13), (0, 0.14)], (LX1 - 0.12, -3.6, 2.05), M["lamp_glass"], hl, 12)
rod("Landing_JetArm", (LX1, -3.6, 2.0), (LX1 - 0.12, -3.6, 2.05), 0.01, M["brass"], hl)
point_light("Landing_Jet_Flame", (LX1 - 0.12, -3.6, 2.12), 20, 0.05, (1.0, 0.75, 0.45))
side_chair("Landing_Chair", (LX1 - 0.3, -4.0, 0), 270, hl, M["leather"])

# the dining room
RX0_, RX1_, RY0_, RY1_, RH_ = -9.4, HX0 - 0.15, -2.2, 3.3, 4.4
box("Dining_Floor", (RX0_ - 0.15, RY0_ - 0.15, -0.05), (RX1_, RY1_ + 0.15, 0), M["floor"], hl)
box("Dining_Ceiling", (RX0_ - 0.15, RY0_ - 0.15, RH_), (RX1_, RY1_ + 0.15, RH_ + 0.1), M["ceiling"], hl)
box("Dining_WallW", (RX0_ - 0.15, RY0_ - 0.15, 0), (RX0_, RY1_ + 0.15, RH_), M["damask"], hl)
box("Dining_WallS", (RX0_ - 0.15, RY0_ - 0.15, 0), (RX1_, RY0_, RH_), M["damask"], hl)
box("Dining_WallN", (RX0_ - 0.15, RY1_, 0), (RX1_, RY1_ + 0.15, RH_), M["damask"], hl)
box("Dining_WallE_S", (RX1_ - 0.01, RY0_ - 0.15, 0), (RX1_, HW0 - 0.15, RH_), M["damask"], hl)
box("Dining_WallE_N", (RX1_ - 0.01, HW1 + 0.15, 0), (RX1_, RY1_ + 0.15, RH_), M["damask"], hl)
box("Dining_WallE_T", (RX1_ - 0.01, HW0 - 0.15, HH + 0.1), (RX1_, HW1 + 0.15, RH_), M["damask"], hl)
box("Dining_Rug", (-8.8, -0.8, 0), (-5.6, 1.9, 0.01), M["rug"], hl)
# the table, laid for six, under a five-branched candelabrum
TX, TY = -7.2, 0.55
box("Dining_TableTop", (TX - 1.25, TY - 0.55, 0.74), (TX + 1.25, TY + 0.55, 0.78), M["walnut"], hl, 0.01)
box("Dining_Cloth", (TX - 1.2, TY - 0.5, 0.78), (TX + 1.2, TY + 0.5, 0.782), M["paper"], hl)
for i, x in enumerate((TX - 1.15, TX + 1.15)):
    for j, y in enumerate((TY - 0.45, TY + 0.45)):
        turned_leg(f"Dining_TableLeg_{i}{j}", (x, y, 0), 0.74, M["walnut"], hl, 1.4)
for k, x in enumerate((TX - 0.8, TX, TX + 0.8)):
    side_chair(f"Dining_ChairN_{k}", (x, TY + 0.8, 0), 0, hl, M["leather"])
    side_chair(f"Dining_ChairS_{k}", (x, TY - 0.8, 0), 180, hl, M["leather"])
    for sy in (-1, 1):
        lathe(f"Dining_Plate_{k}_{sy}", [(0, 0), (0.11, 0), (0.125, 0.012), (0, 0.012)], (x, TY + 0.32 * sy, 0.782), M["china"], hl, 20)
        lathe(f"Dining_Glass_{k}_{sy}", [(0, 0), (0.03, 0), (0.008, 0.01), (0.006, 0.08), (0.03, 0.1), (0.035, 0.17), (0.034, 0.17)], (x + 0.16, TY + 0.4 * sy, 0.782), M["glass"], hl, 12)
lathe("Dining_Candelabrum", [(0, 0), (0.1, 0), (0.09, 0.02), (0.03, 0.05), (0.02, 0.38), (0.035, 0.42), (0, 0.44)], (TX, TY, 0.782), M["brass"], hl, 16)
for k in range(5):
    a = k * 2 * math.pi / 5
    cx, cy = TX + 0.17 * math.cos(a) * (k > 0), TY + 0.17 * math.sin(a) * (k > 0)
    cz = 0.782 + (0.5 if k == 0 else 0.4)
    if k:
        rod(f"Dining_CandelabrumArm_{k}", (TX, TY, 0.782 + 0.3), (cx, cy, cz), 0.008, M["brass"], hl)
    cyl(f"Dining_Candle_{k}", (cx, cy, cz), 0.011, 0.16, M["china"], hl, 10)
    flame_tongue(f"Dining_Flame_{k}", (cx, cy, cz + 0.162), 0.034, 0.0075, hl)
point_light("Dining_CandleLight", (TX, TY, 1.45), 70, 0.15, (1.0, 0.72, 0.42))
# a sideboard under a great dark picture on the far wall, and the curtained window on the north wall
box("Dining_Sideboard", (RX0_, -0.6, 0.15), (RX0_ + 0.55, 1.7, 0.95), M["walnut"], hl, 0.01)
box("Dining_SideboardTop", (RX0_, -0.65, 0.95), (RX0_ + 0.6, 1.75, 0.99), M["walnut"], hl, 0.008)
for k, y in enumerate((-0.2, 0.55, 1.3)):
    lathe(f"Dining_Tureen_{k}", [(0, 0), (0.08, 0), (0.12, 0.08), (0.1, 0.14), (0.03, 0.16), (0.02, 0.2), (0, 0.2)], (RX0_ + 0.3, y, 0.99), M["china"] if k != 1 else M["brass"], hl, 16)
box("Dining_Picture_Frame", (RX0_, -0.35, 1.5), (RX0_ + 0.05, 1.45, 2.85), M["ebony"], hl, 0.006)
art("Dining_Picture", "reichenbach", (RX0_ + 0.04, -0.27, 1.58), (RX0_ + 0.056, 1.37, 2.77), hl, FACE_E)
curtain_y("Dining_Curtain_W", -8.7, -7.75, 3.6, RY1_ - 0.05, M["curtain"], hl, folds=5)
curtain_y("Dining_Curtain_E", -7.75, -6.8, 3.6, RY1_ - 0.05, M["curtain"], hl, folds=5)
box("Dining_CurtainRod", (-8.9, RY1_ - 0.14, 3.6), (-6.6, RY1_ - 0.1, 3.64), M["ebony"], hl)

# ================================================================= BAKER STREET, AT NIGHT (outside the east window)
# The street is one flight below the floor. Across it stands a terrace of tall brick houses with a
# few windows still lit: a tobacconist's, lodgings to let, and a covered passage beside the shop
# with a lamp burning somewhere inside it. A man waits under the gas lamp and does not look up.
stc = C["12_Street"]
rng = random.Random(221)
FX = W + 14.0                                         # the opposite building line
FE = Facade("W", FX)
box("Street_Road", (W + 0.15, -30, ZST - 0.1), (FX - 2.5, 40, ZST), M["road"], stc)
box("Street_PavementNear", (W + 0.15, -30, ZST), (W + 2.6, 40, ZST + 0.15), M["stone"], stc)
box("Street_PavementFar", (FX - 2.5, -30, ZST), (FX, 40, ZST + 0.15), M["stone"], stc)
for k in range(-8, 11):                               # kerbstones and paving joints
    box(f"Street_Kerb_{k}", (FX - 2.52, k * 3.6, ZST), (FX - 2.46, k * 3.6 + 3.55, ZST + 0.16), M["stucco"], stc)
    box(f"Street_KerbNear_{k}", (W + 2.56, k * 3.6, ZST), (W + 2.62, k * 3.6 + 3.55, ZST + 0.16), M["stucco"], stc)
houses = terrace("House", FE, -18.6, 9, 5.6, ZST, stc, rng, lit=0.22, front=True, passage=(4, 3.95, 5.55, 3.0),
                 force_lit={"House_3_W01", "House_3_W02", "House_4_W10"})
# people in three of the lit windows, seen only as their shapes against the light: a couple talking,
# a woman pouring out for an old man, a man pacing with his hands behind him. The viewer moves them.
def win_rect(hi, fi, ci):
    a0, a1, _ = houses[hi]
    cols = [a0 + 0.9, (a0 + a1) / 2, a1 - 0.9]
    wz, hgt, wdt = [(ZST + 4.5, 2.6, 1.05), (ZST + 8.0, 2.1, 0.95), (ZST + 11.1, 1.5, 0.85)][fi]
    return (cols[ci] - wdt / 2 + 0.06, cols[ci] + wdt / 2 - 0.06, wz, wz + hgt)
r = win_rect(3, 0, 1); am = (r[0] + r[1]) / 2
window_figure("Sil_Wife", "woman", FE, am - 0.2, r[2] - 0.35, 1, r, stc)
window_figure("Sil_Husband", "man", FE, am + 0.22, r[2] - 0.38, -1, r, stc)
r = win_rect(3, 0, 2); am = (r[0] + r[1]) / 2
window_figure("Sil_Pourer", "woman", FE, am + 0.2, r[2] - 0.35, -1, r, stc)
window_figure("Sil_OldMan", "old", FE, am - 0.24, r[2] - 0.62, 1, r, stc)     # seated
r = win_rect(4, 1, 0); am = (r[0] + r[1]) / 2
window_figure("Sil_Pacer", "man", FE, am, r[2] - 0.4, 1, r, stc, hat=False)

# a few of the dark windows, where someone gets up, lights a lamp, and some while later puts it out
# again: a lit pane laid just over the dark one (unbaked; the viewer shows and hides it)
live_lit = mat("window_lit_live", 0.97, "GLOW")
for k, nm in enumerate(["House_2_W10", "House_4_W02", "House_5_W11", "House_1_W21", "House_3_W20", "House_6_W00", "House_2_W02"]):
    pane = bpy.data.objects.get(nm + "_Pane")
    if pane is None or pane.data.materials[0] != M["pane"]:
        continue
    bb_ = [pane.matrix_world @ Vector(v) for v in pane.bound_box]
    y0_, y1_ = min(v.y for v in bb_), max(v.y for v in bb_)
    z0_, z1_ = min(v.z for v in bb_), max(v.z for v in bb_)
    lp = box(f"StreetLit_{k}", (FX - 0.034, y0_, z0_), (FX - 0.031, y1_, z1_), live_lit, C["People"])
SHOP, PASSAGE = 3, 4
for hi, (a0, a1, top) in enumerate(houses):
    nm = f"House_{hi}"
    if hi == SHOP:      # the tobacconist's, opposite our window
        FE.box(f"{nm}_ShopWin", a0 + 0.5, a1 - 2.0, -0.03, 0.01, ZST + 0.6, ZST + 2.7, M["pane_lit"], stc)
        for k in range(4):
            aa = a0 + 0.5 + (k + 1) * (a1 - 2.5 - a0) / 5
            FE.box(f"{nm}_ShopBar_{k}", aa - 0.025, aa + 0.025, -0.06, -0.03, ZST + 0.6, ZST + 2.7, M["sash"], stc)
        FE.box(f"{nm}_ShopStall", a0 + 0.4, a1 - 1.9, -0.25, 0, ZST + 0.15, ZST + 0.6, M["walnut"], stc)
        FE.art(f"{nm}_Fascia", "fascia_bradley", a0 + 0.5, a1 - 1.9, -0.2, -0.15, ZST + 2.95, ZST + 3.5, stc, frame=M["coat"])
    elif hi != PASSAGE:
        FE.box(f"{nm}_AreaRail", a0, a1 - 1.8, -1.05, -1.0, ZST + 1.0, ZST + 1.05, M["coat"], stc)
        for k in range(int((a1 - 1.8 - a0) / 0.14)):
            aa = a0 + 0.05 + k * 0.14
            FE.box(f"{nm}_AreaSpike_{k}", aa, aa + 0.02, -1.04, -1.02, ZST + 0.15, ZST + 1.15, M["coat"], stc)
        window(FE, f"{nm}_WG", a0 + 0.9, a0 + 2.2, ZST + 0.9, ZST + 3.0, stc, lit=rng.random() < 0.3)
    if hi == PASSAGE + 1:
        FE.art(f"{nm}_ToLet", "sign_lodgings", a0 + 1.25, a0 + 1.85, -0.07, -0.065, ZST + 1.4, ZST + 1.68, stc, frame=M["paper"])
    if hi == SHOP - 1:
        FE.art(f"{nm}_StreetName", "sign_baker", a1 - 1.9, a1 - 0.4, -0.03, -0.02, ZST + 3.98, ZST + 4.28, stc, frame=M["paper"])
# the covered passage: through the arch, a flagged way, damp walls, and a lamp at the far end
_, P0, P1, PH = (PASSAGE, 3.95, 5.55, 3.0)
FE.box("Passage_Floor", P0, P1, 0, 11, ZST - 0.05, ZST + 0.02, M["stone"], stc)
FE.box("Passage_WallL", P0 - 0.3, P0, 0.5, 11, ZST, ZST + 6, M["brick"], stc)
FE.box("Passage_WallR", P1, P1 + 0.3, 0.5, 11, ZST, ZST + 6, M["brick"], stc)
FE.box("Passage_Ceiling", P0, P1, 0.5, 6, ZST + PH, ZST + PH + 0.2, M["brick"], stc)
FE.box("Passage_End", P0 - 0.3, P1 + 0.3, 11, 11.4, ZST, ZST + 6, M["brick"], stc)
FE.box("Passage_Door", P0 + 0.4, P1 - 0.4, 10.98, 11.0, ZST, ZST + 2.2, M["pane"], stc)
FE.box("Passage_LampArm", P1 - 0.5, P1, 7.95, 8.05, ZST + 2.7, ZST + 2.75, M["coat"], stc)
lathe("Passage_Lamp", [(0, 0), (0.08, 0), (0.14, 0.32), (0, 0.32)], FE.p(P1 - 0.5, 8.0, ZST + 2.3), M["lamp_glass"], stc, 4)
point_light("Passage_Lamp_Flame", FE.p(P1 - 0.5, 8.0, ZST + 2.45), 90, 0.1, (1.0, 0.75, 0.45))

gas_lamp("Lamp_A", FX - 1.6, 1.4, ZST + 0.15, stc)
gas_lamp("Lamp_B", FX - 1.6, 13.0, ZST + 0.15, stc)
gas_lamp("Lamp_C", W + 2.2, -6.0, ZST + 0.15, stc)
gas_lamp("Lamp_D", W + 2.2, 9.0, ZST + 0.15, stc)

# ================================================================= THE MEWS (outside the south window)
# Our house is on the corner: the side window looks across a yard wall and a cobbled mews to the
# backs of the next street — sculleries, drainpipes, a stair window lit — and the moon above them.
FS = Facade("N", S - 16.0)
box("Mews_Lane", (-20, S - 16.0, ZST - 0.1), (FX, S - 3.8, ZST), M["road"], stc)
box("Mews_Yard", (-0.2, S - 3.5, ZST - 0.1), (W + 0.15, S - 0.15, ZST), M["stone"], stc)
box("Mews_YardWall", (-0.5, S - 3.8, ZST), (W + 0.6, S - 3.5, ZST + 2.4), M["brick"], stc)
box("Mews_YardCoping", (-0.55, S - 3.85, ZST + 2.4), (W + 0.65, S - 3.45, ZST + 2.52), M["stucco"], stc)
box("Mews_Gate", (4.9, S - 3.82, ZST), (5.9, S - 3.78, ZST + 2.1), M["walnut"], stc)
box("Mews_Privy", (0.3, S - 3.5, ZST), (1.6, S - 2.4, ZST + 2.2), M["brick"], stc)
box("Mews_PrivyRoof", (0.2, S - 3.55, ZST + 2.2), (1.7, S - 2.3, ZST + 2.32), M["slate"], stc)
box("Mews_BackWall", (-0.2, S - 0.15, ZST), (W + 0.15, S, 0), M["brick"], stc)       # our own house, below the window
terrace("Back", FS, -14.0, 7, 5.2, ZST, stc, rng, lit=0.3, front=False)
gas_lamp("Lamp_Mews", 2.4, S - 13.6, ZST, stc, power=100)

# shadow only: the neighbouring houses on our side of Baker Street (never drawn, never seen)
box("Occluder_North", (-0.3, D + 0.3, ZST), (W + 0.15, 40, H + 4.0), M["brick"], stc)

# ---- the people, drawn as Gorey drew them; the viewer moves them a frame at a time
cat("Cat_Wall", (3.4, S - 15.0, ZST + 2.55), 180)     # on a scullery roof across the mews

# ================================================================= the sky
exc = C["13_Exterior"]
# one dome of night sky all round (hatched by the viewer, darker overhead, paler at the horizon and
# round the moon), its faces turned inward
dome = sphere("Exterior_SkyDome", (3.2, 1.0, 0.0), 160.0, M["sky_dome"], exc, segs=(48, 24))
bm = bmesh.new(); bm.from_mesh(dome.data); bmesh.ops.reverse_faces(bm, faces=bm.faces); bm.to_mesh(dome.data); bm.free()
MOON = Vector((-30.0, S - 45.0, 30.0))          # low in the west-south-west
sphere("Exterior_Moon", tuple(MOON), 2.6, M["moon"], exc, segs=(32, 16))

# ================================================================= LIGHTING (for the bake)
# A quarter past four in the morning: the lamps and the fire light the room; the moon, low in the
# south-west, comes in at the side window and lights the far side of Baker Street.
sun_light("Moon", Vector((3.2, 1.0, 0.0)) - MOON, 8.0, 0.4)
world_light(0.006)
area_light("Window_Sky", (W - 0.05, 2.9, 3.1), (-1, 0, 0), 5, 1.3, 4.6)
area_light("WindowE2_Sky", (W - 0.05, (EY0 + EY1) / 2, 2.6), (-1, 0, 0), 3, 0.9, 3.4)
area_light("WindowS_Sky", ((SX0 + SX1) / 2, S + 0.05, 2.6), (0, 1, 0), 4, 1.1, 3.4)
# the lamp's light spread over the desk top: low, off the wall, and its spread narrowed, so it falls on
# the papers and not on the wall behind them
df = area_light("Desk_Fill", (5.78, 0.45, 1.6), (0, 0, -1), 5, 0.6, 1.4)
df.data.spread = math.radians(55)
area_light("Room_Fill", (3.2, 1.0, H - 0.3), (0, 0, -1), 3, 5.0, 5.0)
area_light("Room_Fill_S", (3.2, -1.6, H - 0.3), (0, 0, -1), 2, 4.0, 4.0)

finish(OUT)
