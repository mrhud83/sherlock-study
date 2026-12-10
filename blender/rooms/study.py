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
                               "08_Furniture", "09_Props", "12_Street", "13_Exterior"])
scene = kit.scene
M.update(
    log=mat("logs", 0.55), flame=mat("flame", 1.0, "FLAME", emit=6.0, emit_col=(1.0, 0.62, 0.25)),
    case=mat("bookcase_wood", 0.42), case_back=mat("bookcase_back", 0.3), wool=mat("throw_wool", 0.92),
    fringe=mat("throw_fringe", 0.9, "FRINGE"), rug=mat("rug_sprig", 0.94, "RUG"), rug_border=mat("rug_border", 0.6),
    box_front=mat("puzzlebox_front", 1.0, "BOX_FRONT"), box_top=mat("puzzlebox_top", 1.0, "BOX_TOP"),
    box=mat("puzzlebox_ebony", 0.05), urn=mat("urn_black", 0.18), deal=mat("deal_table", 0.74),
    figure=M["coat"], letter=mat("letter_page", 1.0, "LETTER"),
    candle=mat("candle_flame", 1.0, "GLOW", emit=3.0, emit_col=(1.0, 0.75, 0.4)),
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
box("Wall_W", (-T, S, 0), (0, D, H), M["plaster"], sh)
# East wall with a tall arched window onto Baker Street (y 2.2-3.6, sill 0.65, spring 5.0, top 5.7)
WY0, WY1, WZ0, WZS = 2.2, 3.6, 0.65, 5.0
east = box("Wall_E", (W, S, 0), (W + T, D, H), M["plaster"], sh)
boolean(east, prism("cut", arch_outline(WY0, WY1, WZ0, WZS), W - 0.1, W + T + 0.1, M["plaster"], sh))
# South wall: the door (with a fanlight) and a second, narrower arched window
DX0, DX1, DZ = 0.95, 2.05, 3.0
SX0, SX1, SZ0, SZS = 3.7, 4.9, 0.8, 4.3
south = box("Wall_S", (0, S - T, 0), (W, S, H), M["plaster"], sh)
boolean(south, slab_xz("cut", arch_outline(DX0, DX1, -0.1, DZ), S - T - 0.1, S + 0.1, M["plaster"], sh))
boolean(south, slab_xz("cut", arch_outline(SX0, SX1, SZ0, SZS), S - T - 0.1, S + 0.1, M["plaster"], sh))
for nm, a, b in [("N", (0, D - 0.03, 0), (W, D, 0.18)), ("W", (0, S, 0), (0.03, D, 0.18)),
                 ("E_a", (W - 0.03, S, 0), (W, WY0, 0.18)),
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
box("ChimneyBreast", (CB0, CBY, 0), (CB1, D, H), M["damask"], fp)
face_material(bpy.data.objects["ChimneyBreast"], M["damask"], lambda n: True)
MX0, MX1 = 2.45, 3.95           # mantel surround
surround = slab_xz("Mantel_Surround", [(MX0, 0), (MX1, 0), (MX1, 1.42), (MX0, 1.42)], CBY - 0.12, CBY, M["marble"], fp)
boolean(surround, slab_xz("cut", arch_outline(2.78, 3.62, -0.1, 0.62), CBY - 0.3, CBY + 0.1, M["marble"], fp))
for x in (MX0 + 0.08, MX1 - 0.08):   # pilasters and corbels
    box(f"Mantel_Pilaster_{x:.2f}", (x - 0.08, CBY - 0.17, 0), (x + 0.08, CBY - 0.12, 1.2), M["marble"], fp, 0.01)
    box(f"Mantel_Corbel_{x:.2f}", (x - 0.09, CBY - 0.24, 1.12), (x + 0.09, CBY - 0.12, 1.42), M["marble"], fp, 0.03, 3)
box("Mantel_Shelf", (MX0 - 0.1, CBY - 0.3, 1.42), (MX1 + 0.1, CBY, 1.5), M["marble"], fp, 0.02, 3)
# hollow firebox: back wall, cheeks and hearth floor, so the fire shows through the arch
box("Firebox_Back", (2.75, CBY + 0.3, 0), (3.65, CBY + 0.36, 1.05), M["soot"], fp)
box("Firebox_Cheek_L", (2.72, CBY - 0.12, 0), (2.8, CBY + 0.36, 1.05), M["soot"], fp)
box("Firebox_Cheek_R", (3.6, CBY - 0.12, 0), (3.68, CBY + 0.36, 1.05), M["soot"], fp)
box("Firebox_Floor", (2.75, CBY - 0.12, 0), (3.65, CBY + 0.36, 0.03), M["soot"], fp)
box("Firebox_Roof", (2.75, CBY - 0.12, 0.98), (3.65, CBY + 0.36, 1.05), M["soot"], fp)
# open the arch through the chimney breast itself (new faces take the soot material)
boolean(bpy.data.objects["ChimneyBreast"], slab_xz("cut", arch_outline(2.78, 3.62, -0.1, 0.62), CBY - 0.3, CBY + 0.3, M["soot"], fp))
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
    return slab_xz(name, outline, y - 0.015, y + 0.015, m, c)

for i, (x, h, w, lean) in enumerate([(3.02, 0.42, 0.06, 1.0), (3.22, 0.55, 0.075, -0.8), (3.4, 0.36, 0.055, 0.7)]):
    flame(f"Flame_{i}", x, CBY + 0.06 + 0.03 * i, 0.22, h, w, lean, M["flame"], fp)
fire = bpy.data.lights.new("Fire_Glow", "POINT"); fire.energy = 150; fire.color = (1.0, 0.55, 0.25); fire.shadow_soft_size = 0.25
fo = bpy.data.objects.new("Fire_Glow", fire); fo.location = (3.2, CBY + 0.05, 0.4); C["10_Lighting"].objects.link(fo)

# Mantel: the Falls at Reichenbach leaning on the breast; beneath it, the skull resting on the
# Professor's own treatise; a Persian slipper of shag; letters transfixed by a jack-knife.
mz = 1.5
turn(box("Picture_Falls_Frame", (2.84, CBY - 0.06, mz), (3.40, CBY - 0.02, mz + 0.72), M["ebony"], fp, 0.004), (math.radians(-8), 0, 0))
pf = art("Picture_Falls_Canvas", "reichenbach", (2.89, CBY - 0.068, mz + 0.05), (3.35, CBY - 0.05, mz + 0.663), fp, FACE_S)
turn(pf, (math.radians(-8), 0, 0))
cup = lathe("Teacup", [(0, 0), (0.03, 0), (0.045, 0.02), (0.05, 0.06), (0.046, 0.065), (0, 0.065)], (3.5, CBY - 0.2, mz), M["china"], fp)
lathe("Saucer", [(0, 0), (0.07, 0), (0.075, 0.012), (0, 0.012)], (3.5, CBY - 0.2, mz - 0.004), M["china"], fp)
for i, cell in enumerate(["mantel_scrapbook", "mantel_binomial", "mantel_asteroid"]):
    bk = box(f"Mantel_Book_{i}", (3.58, CBY - 0.24 + i * 0.006, mz + i * 0.045), (3.88, CBY - 0.04, mz + (i + 1) * 0.045 - 0.004), BOOKS[(i * 2 + 3) % 7], fp)
    bk["atlas"] = cell; bk["atlas_rot"] = 0
    face_material(bk, M["art"], FACE_S)
# the Persian slipper, toe curled, stuffed with tobacco
sl = sphere("Mantel_Slipper", (2.6, CBY - 0.17, mz + 0.035), 0.1, M["leather"], fp, (1.0, 0.42, 0.36))
sphere("Mantel_Slipper_Shag", (2.64, CBY - 0.17, mz + 0.055), 0.06, M["log"], fp, (1.0, 0.55, 0.3))
toe = cyl("Mantel_Slipper_Toe", (2.5, CBY - 0.17, mz + 0.03), 0.018, 0.07, M["leather"], fp, 10, 0.004)
toe.rotation_euler = (0, math.radians(-35), 0)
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
sk = sphere("Skull", (3.72, CBY - 0.15, mz + 0.22), 0.075, M["bone"], fp, (0.85, 1.0, 0.95))
sphere("Skull_Jaw", (3.72, CBY - 0.19, mz + 0.16), 0.05, M["bone"], fp, (0.75, 0.8, 0.5))
for dx in (-0.028, 0.028):
    sphere(f"Skull_Eye_{dx}", (3.72 + dx, CBY - 0.215, mz + 0.23), 0.02, M["soot"], fp)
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

def bookcase(tag, x0, x1, top=4.25, titles=None):
    titles = titles or {}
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
            w = random.uniform(0.025, 0.055); h = random.uniform(0.24, 0.37); d = random.uniform(0.2, 0.28)
            if x + w > x1 - 0.06: break
            add_book(bm, mats, (x, y1 - 0.03 - d, sz + 0.03), (x + w, y1 - 0.03, sz + 0.03 + h))
            x += w + random.uniform(0, 0.004)
    bm.to_mesh(me); bm.free()
    o = new_obj(f"{tag}_Books", me, bc, BOOKS)

def add_book(bm, mats, mn, mx):
    r = bmesh.ops.create_cube(bm, size=1.0)
    mi = random.choices(range(len(BOOKS)), weights=[1, 1, 2, 3, 5, 6, 5])[0]
    for v in r["verts"]:
        v.co = Vector((mn[0] + (v.co.x + 0.5) * (mx[0] - mn[0]), mn[1] + (v.co.y + 0.5) * (mx[1] - mn[1]), mn[2] + (v.co.z + 0.5) * (mx[2] - mn[2])))
    vs = set(r["verts"])
    for f_ in bm.faces:
        if all(v in vs for v in f_.verts): f_.material_index = mi

# His own monographs and the commonplace index (west); the reference shelf, the bookseller's
# disguise from his return, and one story the world is not yet prepared for (east).
bookcase("Bookcase_L", 0.85, 2.2, titles={
    3: ["spine_ashes", "spine_footsteps", "spine_tattoo", "spine_hand", "spine_ears"],
    2: ["spine_lassus", "spine_index_v", "spine_index_m", "spine_bees"]})
bookcase("Bookcase_R", 4.2, 5.55, titles={
    3: ["spine_bradshaw", "spine_whitaker", "spine_britannica", "spine_martyrdom", "spine_rat"],
    2: ["spine_birds", "spine_catullus", "spine_holywar", "spine_hafiz", "spine_petrarch"]})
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
box("Door_Landing", (DX0 - 0.3, S - 0.9, 0), (DX1 + 0.3, S - 0.85, DZ + 0.8), M["soot"], dr)
fl = slab_xz("Door_Fanlight", arch_outline(DX0, DX1, DZ - 0.05, DZ), S - 0.1, S - 0.07, M["frame"], dr)
boolean(fl, slab_xz("cut", arch_outline(DX0 + 0.05, DX1 - 0.05, DZ - 0.1, DZ), S - 0.2, S, M["frame"], dr))
for k in range(5):                                       # fanlight glazing bars, like a sunburst
    a = math.pi * (k + 1) / 6
    bar = box(f"Door_Fan_Bar_{k}", (-0.01, -0.012, 0), (0.01, 0.012, 0.52), M["frame"], dr)
    bar.location = ((DX0 + DX1) / 2, S - 0.085, DZ); bar.rotation_euler = (0, math.pi / 2 - a, 0)
for nm, a, b in [("L", (DX0 - 0.14, S, 0), (DX0, S + 0.035, DZ + 0.6)), ("R", (DX1, S, 0), (DX1 + 0.14, S + 0.035, DZ + 0.6)),
                 ("T", (DX0 - 0.18, S, DZ + 0.6), (DX1 + 0.18, S + 0.05, DZ + 0.72))]:
    box(f"Door_Architrave_{nm}", a, b, M["trim"], dr, 0.008)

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
# clawed feet, and a fringed wool throw slung over one shoulder.
ch = C["05_Station_ThinkingChair"]
CHX, CHY = 0.95, 1.9
chair_parts = []
chair_parts.append(soft(box("Chair_Seat", (-0.4, -0.36, 0.17), (0.4, 0.42, 0.47), M["leather"], ch, 0.05, 2), 1))
chair_parts.append(soft(box("Chair_Cushion", (-0.31, -0.42, 0.47), (0.31, 0.3, 0.6), M["leather"], ch, 0.06, 2)))
BACK_R, BACK_SPRING = 0.43, 1.18
def back_top(x):
    return BACK_SPRING + math.sqrt(max(BACK_R ** 2 - x ** 2, 0.0)) * 1.05
back = slab_xz("Chair_Back", arch_outline(-BACK_R, BACK_R, 0.45, BACK_SPRING, 20), 0.3, 0.48, M["leather"], ch)
b_ = back.modifiers.new("Bevel", "BEVEL"); b_.width = 0.04; b_.segments = 3; b_.limit_method = "ANGLE"
chair_parts.append(back)
for sx in (-1, 1):
    ear = [(0.42, 1.36), (0.2, 1.36), (0.0, 1.27), (-0.12, 1.1), (-0.16, 0.9), (-0.1, 0.74), (0.0, 0.66), (0.42, 0.66)]
    wing = prism(f"Chair_Wing_{sx}", ear, 0.36 * sx - 0.055, 0.36 * sx + 0.055, M["leather"], ch)
    bw = wing.modifiers.new("Bevel", "BEVEL"); bw.width = 0.035; bw.segments = 3; bw.limit_method = "ANGLE"
    chair_parts.append(wing)
    chair_parts.append(soft(box(f"Chair_ArmPanel_{sx}", (0.4 * sx - 0.07, -0.38, 0.17), (0.4 * sx + 0.07, 0.36, 0.64), M["leather"], ch, 0.03, 2), 1))
    roll = cyl(f"Chair_ArmRoll_{sx}", (0.42 * sx, -0.44, 0.66), 0.085, 0.8, M["leather"], ch, 20)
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
TX0, TX1 = -0.42, 0.1
chair_parts.append(draped_throw("Chair_Throw", TX0, TX1, M["wool"], ch))
for k in range(26):                                     # fringe along the front hem
    x = TX0 + 0.01 + k * (TX1 - TX0 - 0.02) / 25
    z_hem = 0.78 - 0.06 * ((x - TX0) / (TX1 - TX0) - 0.5)
    chair_parts.append(box(f"Chair_Fringe_{k}", (x, 0.2, z_hem - 0.11 - random.uniform(0, 0.02)), (x + 0.008, 0.215, z_hem + 0.01), M["fringe"], ch))
chair = empty("ThinkingChair", (CHX, CHY, 0), ch)
for p in chair_parts: p.parent = chair
chair.rotation_euler = (0, 0, math.radians(52))     # three-quarter view, turned toward the room
# spindly tripod side table
st = empty("SideTable", (1.75, 1.35, 0), ch)
for p in [cyl("SideTable_Top", (0, 0, 0.66), 0.17, 0.02, M["walnut"], ch, 24),
          lathe("SideTable_Column", [(0, 0.16), (0.02, 0.16), (0.03, 0.24), (0.012, 0.3), (0.012, 0.6), (0.022, 0.64), (0, 0.66)], (0, 0, 0), M["walnut"], ch, 12)]:
    p.parent = st
for k in range(3):
    a = k * 2 * math.pi / 3
    rod(f"SideTable_Leg_{k}", (0.015 * math.cos(a), 0.015 * math.sin(a), 0.2), (0.21 * math.cos(a), 0.21 * math.sin(a), 0.0),
        0.012, M["walnut"], ch, 0.007).parent = st

floor_lamp("FloorLamp_Bookcase", (5.85, 4.3, 0), fu, 75)
# left cabinet with a table lamp
box("Cabinet_W", (0.0, 3.2, 0), (0.5, 4.2, 1.05), M["walnut"], fu, 0.01)
box("Cabinet_W_Top", (-0.0, 3.17, 1.05), (0.53, 4.23, 1.09), M["walnut"], fu, 0.01)
floor_lamp("TableLamp_Cabinet", (0.26, 3.7, 1.09), fu, 38, h=0.62, table=True)

# Patterned side chair (balloon back) beside the right bookcase
side_chair("SideChair_Fleur", (4.75, 3.65, 0), 200, fu)

# Desk by the window
dk = C["06_Station_Desk"]
desk = empty("Desk", (5.65, 1.45, 0), dk)
parts = [box("Desk_Top", (-0.34, -0.62, 0.76), (0.34, 0.62, 0.8), M["walnut"], dk, 0.008),
         box("Desk_Apron", (-0.3, -0.58, 0.64), (0.3, 0.58, 0.76), M["walnut"], dk),
         box("Desk_Drawer", (-0.31, -0.3, 0.655), (-0.3, 0.3, 0.745), M["ebony"], dk)]
for i, (x, y) in enumerate([(-0.28, -0.56), (0.28, -0.56), (-0.28, 0.56), (0.28, 0.56)]):
    parts.append(turned_leg(f"Desk_Leg_{i}", (x, y, 0), 0.64, M["walnut"], dk))
for k in range(3):
    zz = 0.8 + k * 0.05
    parts.append(box(f"Desk_Books_{k}", (-0.15 + 0.01 * k, 0.24, zz), (0.14, 0.58 - 0.02 * k, zz + 0.046), BOOKS[(k * 3 + 1) % 7], dk, 0.003))
parts.append(box("Desk_Books2", (-0.1, -0.5, 0.8), (0.16, -0.15, 0.86), BOOKS[5], dk, 0.003))
inkwell = cyl("Desk_Inkwell", (0.2, -0.42, 0.8), 0.035, 0.06, M["ebony"], dk, 12)
quill = cyl("Desk_Quill", (0.2, -0.42, 0.84), 0.004, 0.28, M["bone"], dk, 6, 0.012)
quill.rotation_euler = (0.4, 0.2, 0)
parts += [inkwell, quill]
for p in parts: p.parent = desk
side_chair("DeskChair", (5.08, 1.45, 0), 90, dk)    # faces the desk

# The letter on the desk (the way into the game) and papers strewn about the desk and table.
LETTER = (5.5005, 1.45)          # centre, world x/y; 0.297 long (+x, away from the seat) x 0.21 wide
gl = box("GameLetter", (LETTER[0] - 0.1485, LETTER[1] - 0.105, 0.8), (LETTER[0] + 0.1485, LETTER[1] + 0.105, 0.8015), M["paper"], dk)
gl["atlas_rot"] = 1          # read from the chair: the top of the page points away (+x)
face_material(gl, M["letter"], FACE_UP)
# a candle at the desk's far corner
lathe("Desk_Candlestick", [(0, 0), (0.05, 0), (0.05, 0.012), (0.012, 0.03), (0.01, 0.1), (0.025, 0.11), (0, 0.115)], (5.88, 0.98, 0.8), M["brass"], dk, 14)
cyl("Desk_Candle", (5.88, 0.98, 0.915), 0.011, 0.12, M["china"], dk, 10)
lathe("Desk_CandleFlame", [(0, 0), (0.007, 0.006), (0.006, 0.02), (0, 0.036)], (5.88, 0.98, 1.04), M["candle"], dk, 8)
point_light("Desk_Candle_Light", (5.88, 0.98, 1.07), 9, 0.02, (1.0, 0.72, 0.4))
empty("GAME_LETTER", (LETTER[0], LETTER[1], 0.8016), dk)["size"] = [0.297, 0.21]

def sheet(name, x, y, z, rot, tilt=0.0):
    o = box(name, (x - 0.105, y - 0.1485, z), (x + 0.105, y + 0.1485, z + 0.0015), M["note"], C["09_Props"])
    turn(o, (tilt, 0, rot))
    face_material(o, M["paper"], lambda n: abs(n.z) < 0.5)
    return o

def on_rug(x, y):
    return 1.0 < x < 5.2 and 0.45 < y < 3.35

for i, (x, y) in enumerate([(5.78, 1.78), (5.86, 1.08), (5.2, 2.0)]):
    sheet(f"Paper_Desk_{i}", x, y, 0.8 if x > 5.3 else 0.0, random.uniform(-0.9, 0.9))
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
      (3.85, 1.85, 0.6), M["glass"], pb, 20)
lathe("BellJar_Base", [(0, 0), (0.085, 0), (0.085, 0.02), (0, 0.02)], (3.85, 1.85, 0.6), M["ebony"], pb, 20)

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
def flask(name, loc, rb, neck, c, tilt=None):
    o = lathe(name, [(0, 0), (rb * 0.6, 0), (rb, rb * 0.6), (rb * 0.9, rb * 1.3), (0.018, rb * 1.9), (0.016, rb * 1.9 + neck), (0.02, rb * 1.9 + neck + 0.01), (0, rb * 1.9 + neck + 0.01)], loc, M["glass"], c, 18)
    if tilt: o.rotation_euler = tilt
    return o
flask("Chem_Flask_0", (0.3, -1.95, 0.84), 0.07, 0.12, pr)
flask("Chem_Flask_1", (0.55, -1.6, 0.84), 0.05, 0.16, pr)
rt = lathe("Chem_Retort", [(0, 0), (0.07, 0.02), (0.09, 0.08), (0.07, 0.15), (0.03, 0.18), (0, 0.18)], (0.35, -1.35, 0.84), M["glass"], pr, 18)
spout = cyl("Chem_Retort_Spout", (0.37, -1.35, 1.0), 0.015, 0.32, M["glass"], pr, 8, 0.008)
spout.rotation_euler = (0, math.radians(70), 0)
box("Chem_Rack", (0.15, -1.15, 0.84), (0.6, -1.05, 0.9), M["walnut"], pr, 0.004)
for k in range(6):
    cyl(f"Chem_Tube_{k}", (0.19 + k * 0.075, -1.1, 0.86), 0.011, 0.16, M["glass"], pr, 8)
lathe("Chem_Burner", [(0, 0), (0.04, 0), (0.04, 0.01), (0.012, 0.02), (0.01, 0.14), (0, 0.14)], (0.62, -1.3, 0.84), M["brass"], pr, 12)
lathe("Chem_Stool", [(0, 0), (0.17, 0), (0.17, 0.035), (0, 0.035)], (1.05, -1.45, 0.72), M["walnut"], fu2, 20)
stool_feet = []
for k in range(3):
    a = k * 2 * math.pi / 3
    top, foot = (1.05 + 0.12 * math.cos(a), -1.45 + 0.12 * math.sin(a), 0.72), (1.05 + 0.2 * math.cos(a), -1.45 + 0.2 * math.sin(a), 0.0)
    rod(f"Chem_Stool_Leg_{k}", foot, top, 0.014, M["walnut"], fu2, 0.011)
    stool_feet.append(Vector(foot) * 0.7 + Vector(top) * 0.3)
for k in range(3):
    rod(f"Chem_Stool_Ring_{k}", stool_feet[k], stool_feet[(k + 1) % 3], 0.007, M["walnut"], fu2)
for k, (x, z, h) in enumerate([(0.08, 1.2, 0.03)]):
    box("Chem_Shelf", (0, -2.3, 1.25), (0.22, -0.8, 1.28), M["walnut"], fu2)
for k in range(7):
    y = -2.2 + k * 0.2
    lathe(f"Chem_Bottle_{k}", [(0, 0), (0.035, 0), (0.035, 0.09 + 0.03 * (k % 3)), (0.012, 0.12 + 0.03 * (k % 3)), (0.012, 0.15 + 0.03 * (k % 3)), (0, 0.15 + 0.03 * (k % 3))],
          (0.1, y, 1.28), BOOKS[k % 3] if k % 2 else M["glass"], pr, 12)
art("Wall_VR", "vr", (0.0, -2.05, 1.62), (0.0012, -1.0, 2.27), pr, FACE_E, frame=M["plaster"], art_mat=M["art_plaster"])

# ---- the moor, on the west wall above the chair
framed("Map_Dartmoor", "dartmoor", pr, "W", 0.1, 0.98, 1.75, 2.39)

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
violin("Violin", (4.1, S + 0.52, 0.575), (math.radians(2), math.radians(-6), math.radians(-78)), pr)
violin_bow("Violin_Bow", (3.72, S + 0.3, 0.57), (4.42, S + 0.74, 0.585), pr)

# ---- General Gordon and Henry Ward Beecher, on the south wall beside the window
framed("Portrait_Gordon", "portrait_gordon", pr, "S", 5.3, 5.62, 2.15, 2.57, border=0.03)
framed("Portrait_Beecher", "portrait_beecher", pr, "S", 5.82, 6.14, 2.15, 2.57, border=0.03)

# ---- the sideboard (east wall, south) with the gasogene and the tantalus; the Gloria Scott above
SBY0, SBY1 = -2.1, -0.7
box("Sideboard", (W - 0.5, SBY0, 0.12), (W, SBY1, 0.92), M["walnut"], fu2, 0.01)
box("Sideboard_Top", (W - 0.54, SBY0 - 0.04, 0.92), (W, SBY1 + 0.04, 0.96), M["walnut"], fu2, 0.008)
for k in range(3):
    y0_ = SBY0 + 0.06 + k * (SBY1 - SBY0 - 0.12) / 3
    box(f"Sideboard_Door_{k}", (W - 0.51, y0_ + 0.02, 0.18), (W - 0.5, y0_ + (SBY1 - SBY0 - 0.12) / 3 - 0.02, 0.86), M["ebony"], fu2)
for i, y in enumerate([SBY0 + 0.05, SBY1 - 0.05]):
    lathe(f"Sideboard_Foot_{i}", [(0, 0), (0.03, 0), (0.04, 0.12), (0, 0.12)], (W - 0.45, y, 0), M["ebony"], fu2, 10)
gx, gy = W - 0.25, SBY0 + 0.35
sphere("Gasogene_Low", (gx, gy, 1.06), 0.1, M["glass"], pr)
sphere("Gasogene_High", (gx, gy, 1.24), 0.075, M["glass"], pr)
cyl("Gasogene_Neck", (gx, gy, 1.3), 0.02, 0.12, M["brass"], pr, 10)
for k in range(6):                                        # its wire cage
    a = k * math.pi / 3
    wr = cyl(f"Gasogene_Wire_{k}", (gx + 0.1 * math.cos(a), gy + 0.1 * math.sin(a), 0.96), 0.003, 0.36, M["iron"], pr, 4)
box("Tantalus", (W - 0.42, SBY1 - 0.55, 0.96), (W - 0.1, SBY1 - 0.15, 1.0), M["walnut"], pr, 0.005)
for k in range(3):
    lathe(f"Tantalus_Decanter_{k}", [(0, 0), (0.05, 0), (0.055, 0.12), (0.02, 0.17), (0.02, 0.2), (0.035, 0.22), (0, 0.25)], (W - 0.26, SBY1 - 0.48 + k * 0.13, 1.0), M["glass"], pr, 16)
box("Tantalus_Bar", (W - 0.28, SBY1 - 0.55, 1.18), (W - 0.24, SBY1 - 0.15, 1.2), M["brass"], pr)
framed("Print_GloriaScott", "gloria", pr, "E", -1.8, -0.98, 1.6, 2.22)

# ---- the woman's photograph, propped on the desk, facing the chair
ph = art("Desk_Photo", "woman", (5.95, 1.66, 0.8), (5.962, 1.76, 0.939), pr, FACE_W)
turn(ph, (0, math.radians(-10), 0))
box("Desk_Photo_Strut", (5.97, 1.7, 0.8), (6.01, 1.72, 0.9), M["ebony"], pr)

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
houses = terrace("House", FE, -18.6, 9, 5.6, ZST, stc, rng, lit=0.22, front=True, passage=(4, 3.95, 5.55, 3.0))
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
point_light("Passage_Lamp_Flame", FE.p(P1 - 0.5, 8.0, ZST + 2.45), 45, 0.1, (1.0, 0.75, 0.45))

gas_lamp("Lamp_A", FX - 1.6, 1.4, ZST + 0.15, stc)
gas_lamp("Lamp_B", FX - 1.6, 13.0, ZST + 0.15, stc)
gas_lamp("Lamp_C", W + 2.2, -6.0, ZST + 0.15, stc)
gas_lamp("Lamp_D", W + 2.2, 9.0, ZST + 0.15, stc)

# the hansom, waiting at the far kerb, facing north, with its horse
hx, hy = FX - 3.4, 5.6
for sx in (-1, 1):
    wx = hx + 0.75 * sx
    ring = lathe(f"Hansom_Wheel_{sx}", [(0.8, -0.02), (0.86, -0.02), (0.86, 0.02), (0.8, 0.02)], (wx, hy, ZST + 0.86), M["coat"], stc, 32)
    ring.rotation_euler = (0, math.pi / 2, 0)
    for k in range(10):
        a = k * math.pi / 5
        rod(f"Hansom_Spoke_{sx}_{k}", (wx, hy, ZST + 0.86), (wx, hy + 0.8 * math.cos(a), ZST + 0.86 + 0.8 * math.sin(a)), 0.014, M["coat"], stc, segs=6)
    cyl(f"Hansom_Hub_{sx}", (wx - 0.06 * sx, hy, ZST + 0.86), 0.07, 0.12, M["coat"], stc, 12).rotation_euler = (0, math.pi / 2 * sx, 0)
box("Hansom_Axle", (hx - 0.8, hy - 0.03, ZST + 0.83), (hx + 0.8, hy + 0.03, ZST + 0.89), M["coat"], stc)
box("Hansom_Body", (hx - 0.65, hy - 0.7, ZST + 0.95), (hx + 0.65, hy + 0.5, ZST + 2.5), M["coat"], stc, 0.08)
box("Hansom_Apron", (hx - 0.6, hy + 0.5, ZST + 0.95), (hx + 0.6, hy + 0.56, ZST + 1.8), M["walnut"], stc)
box("Hansom_Roof", (hx - 0.7, hy - 0.8, ZST + 2.5), (hx + 0.7, hy + 0.6, ZST + 2.58), M["coat"], stc)
box("Hansom_Perch", (hx - 0.3, hy - 1.05, ZST + 2.3), (hx + 0.3, hy - 0.75, ZST + 2.45), M["coat"], stc)
rod("Hansom_PerchStay", (hx, hy - 0.9, ZST + 2.3), (hx, hy - 0.6, ZST + 1.6), 0.02, M["coat"], stc)
lathe("Hansom_Lamp", [(0, 0), (0.07, 0), (0.09, 0.2), (0, 0.24)], (hx + 0.72, hy + 0.45, ZST + 1.9), M["lamp_glass"], stc, 4)
point_light("Hansom_Lamp_Flame", (hx + 0.72, hy + 0.45, ZST + 2.0), 10, 0.05, (1.0, 0.75, 0.45))
for sx in (-1, 1):
    rod(f"Hansom_Shaft_{sx}", (hx + 0.45 * sx, hy + 0.4, ZST + 1.2), (hx + 0.38 * sx, hy + 3.3, ZST + 1.3), 0.03, M["walnut"], stc)
hz = ZST + 1.35            # the horse, head low, one hind hoof resting
sphere("Horse_Body", (hx, hy + 2.6, hz), 0.42, M["horse"], stc, (0.62, 1.55, 0.72))
for k, (dy, dz) in enumerate([(3.15, 0.3), (3.4, 0.5)]):
    sphere(f"Horse_Neck_{k}", (hx, hy + dy, hz + dz), 0.2, M["horse"], stc, (0.7, 1.1, 1.3))
sphere("Horse_Head", (hx, hy + 3.68, hz + 0.42), 0.13, M["horse"], stc, (0.8, 2.1, 0.9))
for sx in (-1, 1):
    rod(f"Horse_Ear_{sx}", (hx + 0.06 * sx, hy + 3.5, hz + 0.55), (hx + 0.07 * sx, hy + 3.48, hz + 0.68), 0.025, M["horse"], stc, 0.004)
for k, (dx, dy, bend) in enumerate([(-0.17, 2.1, 0), (0.17, 2.1, 0.12), (-0.17, 3.05, 0), (0.17, 3.05, 0)]):
    knee = (hx + dx, hy + dy + bend, ZST + 0.55)
    rod(f"Horse_Leg_{k}a", (hx + dx, hy + dy, hz - 0.15), knee, 0.065, M["horse"], stc, 0.045)
    rod(f"Horse_Leg_{k}b", knee, (hx + dx, hy + dy - bend * 0.5, ZST + 0.04 + bend * 0.3), 0.045, M["horse"], stc, 0.05)
rod("Horse_Tail", (hx, hy + 1.98, hz + 0.15), (hx, hy + 1.85, hz - 0.55), 0.07, M["horse"], stc, 0.02)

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
gas_lamp("Lamp_Mews", 2.4, S - 13.6, ZST, stc, power=45)

# shadow only: the neighbouring houses on our side of Baker Street (never drawn, never seen)
box("Occluder_North", (-0.3, D + 0.3, ZST), (W + 0.15, 40, H + 4.0), M["brick"], stc)

# ---- the people, drawn as Gorey drew them; the viewer moves them a frame at a time
person("Person_Watcher", "gent", (FX - 1.95, 1.9, ZST + 0.15), -90, hat="bowler", umbrella="open")
person("Person_Walker", "gent", (FX - 0.9, -3.0, ZST + 0.15), 180, hat="top", umbrella="furled", h=1.9)
person("Person_Lady", "lady", (FX - 1.3, 8.0, ZST + 0.15), 0)
person("Person_Lurker", "gent", (FX + 0.7, 4.75, ZST), -90, hat="bowler", scarf=True, h=1.75)
person("Person_Cabman", "gent", (hx, hy - 0.9, ZST + 2.45 - 0.42), 180, hat="top", scarf=True, h=1.7)
person("Person_Constable", "constable", (0.0, S - 12.0, ZST), 90, h=1.85)
cat("Cat_Wall", (3.4, S - 15.0, ZST + 2.55), 180)     # on a scullery roof across the mews

# ================================================================= the sky
exc = C["13_Exterior"]
box("Exterior_SkyE", (W + 70, -80, -30), (W + 70.5, 90, 70), M["sky_night"], exc)
box("Exterior_SkyS", (-80, S - 60.5, -30), (80, S - 60, 70), M["sky_night"], exc)
box("Exterior_SkyN", (-80, 90, -30), (90, 90.5, 70), M["sky_night"], exc)
MOON = Vector((-12.0, S - 56.0, 30.0))
sphere("Exterior_Moon", tuple(MOON), 2.6, M["moon"], exc, segs=(32, 16))

# ================================================================= LIGHTING (for the bake)
# A quarter past four in the morning: the lamps and the fire light the room; the moon, low in the
# south-west, comes in at the side window and lights the far side of Baker Street.
sun_light("Moon", Vector((3.2, 1.0, 0.0)) - MOON, 4.5, 0.5)
world_light(0.05)
area_light("Window_Sky", (W - 0.05, 2.9, 3.1), (-1, 0, 0), 14, 1.3, 4.6)
area_light("WindowS_Sky", ((SX0 + SX1) / 2, S + 0.05, 2.6), (0, 1, 0), 10, 1.1, 3.4)
area_light("Room_Fill", (3.2, 1.0, H - 0.3), (0, 0, -1), 170, 5.0, 5.0)
area_light("Room_Fill_S", (3.2, -1.6, H - 0.3), (0, 0, -1), 110, 4.0, 4.0)

finish(OUT)
