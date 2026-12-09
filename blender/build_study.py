"""Greybox of the Holmes study. Run: python3 build_study.py
Units: meters. +X east (window wall), +Y north (fireplace wall), +Z up.
Room interior 5.0 x 4.6 x 3.2.
"""
import bpy, bmesh, math, random, sys
from mathutils import Vector

random.seed(221)
OUT = sys.argv[1] if len(sys.argv) > 1 else "/home/claude/study/sherlock_study_greybox.blend"

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
W, D, H = 5.0, 4.6, 3.2

# ---------------- collections ----------------
def coll(name, parent=None):
    c = bpy.data.collections.new(name)
    (parent or scene.collection).children.link(c)
    return c

C = {n: coll(n) for n in [
    "01_Shell", "02_Fireplace", "03_Builtins", "04_Window",
    "05_Station_ThinkingChair", "06_Station_Desk", "07_Station_PuzzleBox",
    "08_Furniture", "09_Props", "10_Lighting", "11_Cameras", "12_Atmosphere"]}

# ---------------- materials ----------------
def mat(name, color, rough=0.6, metal=0.0, emit=None, emit_str=0.0, transmission=0.0, alpha=1.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*color, 1)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    if transmission:
        b.inputs["Transmission Weight"].default_value = transmission
    if alpha < 1:
        b.inputs["Alpha"].default_value = alpha
    if emit:
        b.inputs["Emission Color"].default_value = (*emit, 1)
        b.inputs["Emission Strength"].default_value = emit_str
    m.diffuse_color = (*color, 1)
    return m

def srgb(h):
    h = h.lstrip("#")
    c = [int(h[i:i+2], 16) / 255 for i in (0, 2, 4)]
    return tuple(((x + 0.055) / 1.055) ** 2.4 if x > 0.04045 else x / 12.92 for x in c)

M = {
    "wall_sage":   mat("M_wall_sage_paint", srgb("#5d6b4c"), 0.85),
    "wallpaper":   mat("M_wallpaper_PLACEHOLDER_custom_damask", srgb("#6b4a33"), 0.8),
    "ceiling":     mat("M_ceiling_distemper", srgb("#cfc4ad"), 0.9),
    "floor":       mat("M_floor_oak_boards", srgb("#3a281c"), 0.45),
    "wood_dark":   mat("M_wood_mahogany_dark", srgb("#3b2216"), 0.4),
    "wood_mid":    mat("M_wood_walnut", srgb("#5a3a24"), 0.45),
    "tile_red":    mat("M_tile_oxblood_glazed", srgb("#5e1616"), 0.15),
    "firebox":     mat("M_firebox_soot", srgb("#0c0a09"), 0.95),
    "iron":        mat("M_cast_iron", srgb("#1a1817"), 0.5, 0.9),
    "brass":       mat("M_brass_aged", srgb("#a07a3a"), 0.3, 1.0),
    "leather":     mat("M_leather_oxblood_cracked", srgb("#5a2618"), 0.45),
    "wool_grey":   mat("M_wool_throw_grey", srgb("#76715f"), 0.95),
    "velvet_green":mat("M_upholstery_green", srgb("#4a5238"), 0.9),
    "cushion":     mat("M_linen_cream", srgb("#d8cdb4"), 0.9),
    "rug":         mat("M_rug_persian_PLACEHOLDER", srgb("#7d2a1f"), 0.95),
    "curtain":     mat("M_velvet_curtain_brown", srgb("#3a2418"), 0.85),
    "sheer":       mat("M_sheer_voile", srgb("#efe4cc"), 0.6, transmission=0.85),
    "glass":       mat("M_glass_old", srgb("#ffffff"), 0.02, transmission=1.0),
    "sky":         mat("M_exterior_sky", srgb("#f3dcae"), 1.0, emit=srgb("#f6e2b8"), emit_str=4.0),
    "trees":       mat("M_exterior_trees", srgb("#5c5a3a"), 1.0, emit=srgb("#8a8250"), emit_str=0.8),
    "shade":       mat("M_lampshade_parchment_lit", srgb("#efe0bf"), 0.8, emit=srgb("#ffc98a"), emit_str=1.2, transmission=0.3),
    "shade_off":   mat("M_lampshade_parchment_off", srgb("#d9c9a6"), 0.8),
    "paper":       mat("M_paper_aged", srgb("#e3d8bf"), 0.9),
    "tapestry":    mat("M_overmantel_textile_PLACEHOLDER", srgb("#4b5a3a"), 0.95),
    "frame_etch":  mat("M_etching_print", srgb("#cfc6b2"), 0.9),
    "ceramic":     mat("M_ceramic_mug", srgb("#e8e2d6"), 0.25),
    "box_hero":    mat("M_puzzlebox_PLACEHOLDER", srgb("#6b3f1f"), 0.3),
    "cab_glow":    mat("M_cabinet_interior_lit", srgb("#7a4a28"), 0.6),
}
BOOK_COLS = [srgb(h) for h in ["#5b1e16", "#2f3b2a", "#24304a", "#6b4a26", "#3d2417",
                               "#7a5a2e", "#1f2a22", "#4a1a20", "#8a7346", "#2b2320"]]
BOOK_MATS = [mat(f"M_book_cloth_{i:02d}", c, 0.7) for i, c in enumerate(BOOK_COLS)]

# ---------------- geometry helpers ----------------
def link(obj, c):
    c.objects.link(obj)
    return obj

def box(name, mn, mx, m, c, parent=None):
    """Axis-aligned box from min corner to max corner (local to parent if given)."""
    mn, mx = Vector(mn), Vector(mx)
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:
        v.co = Vector((v.co.x + 0.5, v.co.y + 0.5, v.co.z + 0.5))
        v.co = mn + Vector((v.co.x * (mx.x - mn.x), v.co.y * (mx.y - mn.y), v.co.z * (mx.z - mn.z)))
    bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new(name, me)
    o.data.materials.append(m)
    link(o, c)
    if parent: o.parent = parent
    return o

def cyl(name, center, r, h, m, c, verts=32, parent=None, r2=None):
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=verts, radius1=r,
                          radius2=r if r2 is None else r2, depth=h)
    bm.to_mesh(me); bm.free()
    for p in me.polygons: p.use_smooth = True
    o = bpy.data.objects.new(name, me)
    o.location = Vector(center) + Vector((0, 0, h / 2))
    o.data.materials.append(m)
    link(o, c)
    if parent: o.parent = parent
    return o

def empty(name, loc, rot_z_deg, c):
    e = bpy.data.objects.new(name, None)
    e.empty_display_type = "PLAIN_AXES"
    e.location = loc
    e.rotation_euler = (0, 0, math.radians(rot_z_deg))
    link(e, c)
    return e

def bevel(o, w=0.008, seg=2):
    mod = o.modifiers.new("Bevel", "BEVEL")
    mod.width = w; mod.segments = seg; mod.limit_method = "ANGLE"
    return o

# ================= 01 SHELL =================
T = 0.15
box("Floor", (0, 0, -0.05), (W, D, 0), M["floor"], C["01_Shell"])
box("Ceiling", (0, 0, H), (W, D, H + 0.1), M["ceiling"], C["01_Shell"])
box("Wall_N", (0, D, 0), (W, D + T, H), M["wall_sage"], C["01_Shell"])
box("Wall_W", (-T, 0, 0), (0, D, H), M["wall_sage"], C["01_Shell"])
box("Wall_S", (0, -T, 0), (W, 0, H), M["wall_sage"], C["01_Shell"])
# East wall with the window opening (y 2.0-3.3, z 0.6-2.85)
WY0, WY1, WZ0, WZ1 = 2.0, 3.3, 0.6, 2.85
box("Wall_E_below", (W, 0, 0), (W + T, D, WZ0), M["wall_sage"], C["01_Shell"])
box("Wall_E_above", (W, 0, WZ1), (W + T, D, H), M["wall_sage"], C["01_Shell"])
box("Wall_E_south", (W, 0, WZ0), (W + T, WY0, WZ1), M["wall_sage"], C["01_Shell"])
box("Wall_E_north", (W, WY1, WZ0), (W + T, D, WZ1), M["wall_sage"], C["01_Shell"])

# Skirting, dado rail, picture rail, cornice on all four walls
for nm, mn, mx in [("N", (0, D - 0.02, 0), (W, D, 1)), ("S", (0, 0, 0), (W, 0.02, 1)),
                   ("W", (0, 0, 0), (0.02, D, 1)), ("E", (W - 0.02, 0, 0), (W, D, 1))]:
    def band(tag, z0, z1, depth):
        a = list(mn); b = list(mx)
        a[2], b[2] = z0, z1
        if nm == "N": a[1] = D - depth
        if nm == "S": b[1] = depth
        if nm == "W": b[0] = depth
        if nm == "E": a[0] = W - depth
        return box(f"Trim_{tag}_{nm}", a, b, M["wood_dark"], C["01_Shell"])
    band("Skirting", 0, 0.22, 0.025)
    band("PictureRail", 2.78, 2.82, 0.02)
    band("Cornice", 3.08, 3.2, 0.08)
# Dark wainscot on the south and west walls (rear of room in the reference)
box("Wainscot_S", (0, 0, 0.22), (W, 0.015, 0.95), M["wood_dark"], C["01_Shell"])
box("Wainscot_W", (0, 0, 0.22), (0.015, D, 0.95), M["wood_dark"], C["01_Shell"])
cyl("Ceiling_Rose", (2.5, 2.3, H - 0.03), 0.22, 0.03, M["ceiling"], C["01_Shell"], 48)

# Door, south wall
box("Door_Frame", (3.35, 0, 0), (4.35, 0.06, 2.35), M["wood_dark"], C["01_Shell"])
door = box("Door_SixPanel", (3.45, 0.03, 0), (4.25, 0.07, 2.25), M["wood_dark"], C["01_Shell"])
for r in range(3):
    for col in range(2):
        z0 = [0.15, 0.95, 1.6][r]; z1 = [0.8, 1.45, 2.12][r]
        x0 = 3.53 + col * 0.38
        box(f"Door_Panel_{r}{col}", (x0, 0.07, z0), (x0 + 0.3, 0.085, z1), M["wood_mid"], C["01_Shell"])
cyl("Door_Knob", (4.15, 0.11, 1.0), 0.03, 0.04, M["brass"], C["01_Shell"])

# ================= 02 FIREPLACE (chimney breast centered on north wall) =================
CB0, CB1, CBY = 1.6, 3.4, 4.1
box("ChimneyBreast_WALLPAPER", (CB0, CBY, 0), (CB1, D, H), M["wallpaper"], C["02_Fireplace"])
box("Hearth_Tile", (1.75, 3.65, 0), (3.25, CBY, 0.04), M["tile_red"], C["02_Fireplace"])
box("Mantel_Leg_L", (1.85, CBY - 0.1, 0), (2.08, CBY, 1.22), M["wood_dark"], C["02_Fireplace"])
box("Mantel_Leg_R", (2.92, CBY - 0.1, 0), (3.15, CBY, 1.22), M["wood_dark"], C["02_Fireplace"])
box("Mantel_Frieze", (1.85, CBY - 0.1, 1.0), (3.15, CBY, 1.22), M["wood_dark"], C["02_Fireplace"])
bevel(box("Mantel_Shelf", (1.76, CBY - 0.2, 1.22), (3.24, CBY, 1.28), M["wood_dark"], C["02_Fireplace"]))
box("Surround_Tiles", (2.08, CBY - 0.02, 0.04), (2.92, CBY - 0.01, 1.0), M["tile_red"], C["02_Fireplace"])
box("Firebox", (2.22, CBY - 0.03, 0.04), (2.78, CBY + 0.25, 0.74), M["firebox"], C["02_Fireplace"])
box("Grate", (2.3, CBY - 0.1, 0.1), (2.7, CBY + 0.05, 0.3), M["iron"], C["02_Fireplace"])
box("Fender_Brass", (1.8, 3.68, 0.04), (3.2, 3.71, 0.12), M["brass"], C["02_Fireplace"])
box("Overmantel_Textile", (2.08, CBY - 0.02, 1.62), (2.92, CBY, 2.22), M["tapestry"], C["02_Fireplace"])
box("Overmantel_Frame", (2.04, CBY - 0.01, 1.58), (2.96, CBY, 2.26), M["wood_dark"], C["02_Fireplace"])
for i, x in enumerate([1.9, 2.05, 2.95, 3.1]):
    cyl(f"Mantel_Ornament_{i}", (x, CBY - 0.1, 1.28), 0.03 + 0.01 * (i % 2), 0.12 + 0.06 * (i % 2), M["brass"], C["02_Fireplace"])

# ================= 03 BUILT-INS (alcoves either side of chimney) =================
def bookcase(tag, x0, x1):
    c = C["03_Builtins"]
    y0, y1 = D - 0.36, D
    box(f"{tag}_Cupboard", (x0, y0 - 0.04, 0), (x1, y1, 0.85), M["wood_dark"], c)
    box(f"{tag}_CupboardTop", (x0 - 0.02, y0 - 0.06, 0.85), (x1 + 0.02, y1, 0.89), M["wood_dark"], c)
    box(f"{tag}_Side_L", (x0, y0, 0.89), (x0 + 0.03, y1, 2.55), M["wood_dark"], c)
    box(f"{tag}_Side_R", (x1 - 0.03, y0, 0.89), (x1, y1, 2.55), M["wood_dark"], c)
    box(f"{tag}_Back", (x0, y1 - 0.01, 0.89), (x1, y1, 2.55), M["wall_sage"], c)
    box(f"{tag}_Crown", (x0 - 0.03, y0 - 0.03, 2.55), (x1 + 0.03, y1, 2.65), M["wood_dark"], c)
    # One mesh per bookcase holding every book, material index per book (cheap draw calls later)
    me = bpy.data.meshes.new(f"{tag}_Books")
    bm = bmesh.new()
    shelves = [0.89, 1.32, 1.75, 2.15]
    for sz in shelves:
        box(f"{tag}_Shelf_{sz:.2f}", (x0 + 0.03, y0, sz), (x1 - 0.03, y1, sz + 0.025), M["wood_dark"], c)
        x = x0 + 0.04
        while x < x1 - 0.08:
            if random.random() < 0.07:      # gaps, leaning and stacked books
                x += random.uniform(0.04, 0.12); continue
            w = random.uniform(0.025, 0.06); h = random.uniform(0.2, 0.36); d = random.uniform(0.18, 0.26)
            r = bmesh.ops.create_cube(bm, size=1.0)
            mi = random.randrange(len(BOOK_MATS))
            for v in r["verts"]:
                v.co = Vector((x + (v.co.x + 0.5) * w, y1 - 0.02 - (v.co.y + 0.5) * d, sz + 0.025 + (v.co.z + 0.5) * h))
            for f in bm.faces:
                if all(v in r["verts"] for v in f.verts): f.material_index = mi
            x += w + random.uniform(0, 0.004)
    bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new(f"{tag}_Books", me)
    for bmat in BOOK_MATS: o.data.materials.append(bmat)
    link(o, c)
    # Cupboard door panels
    mid = (x0 + x1) / 2
    for i, (a, b) in enumerate([(x0 + 0.05, mid - 0.02), (mid + 0.02, x1 - 0.05)]):
        box(f"{tag}_CupboardDoor_{i}", (a, y0 - 0.055, 0.08), (b, y0 - 0.04, 0.78), M["wood_mid"], c)
    # Wallpaper strips flanking the bookcase (wallpaper boundary from the reference)
    box(f"{tag}_WallpaperStrip_L", (x0 - 0.16, D - 0.01, 0.22), (x0 - 0.01, D, 2.78), M["wallpaper"], c)
    box(f"{tag}_WallpaperStrip_R", (x1 + 0.01, D - 0.01, 0.22), (x1 + 0.16, D, 2.78), M["wallpaper"], c)

bookcase("Bookcase_L", 0.35, 1.42)
bookcase("Bookcase_R", 3.58, 4.65)

# ================= 04 WINDOW (tall sash, east wall) =================
cw = C["04_Window"]
box("Window_Sill", (W - 0.1, WY0 - 0.08, WZ0 - 0.04), (W + 0.05, WY1 + 0.08, WZ0), M["wood_dark"], cw)
for nm, a, b in [("Jamb_S", (W + 0.02, WY0, WZ0), (W + 0.1, WY0 + 0.06, WZ1)),
                 ("Jamb_N", (W + 0.02, WY1 - 0.06, WZ0), (W + 0.1, WY1, WZ1)),
                 ("Head", (W + 0.02, WY0, WZ1 - 0.06), (W + 0.1, WY1, WZ1)),
                 ("MeetingRail", (W + 0.03, WY0, 1.70), (W + 0.09, WY1, 1.75)),
                 ("Mullion_Lo", (W + 0.04, 2.63, WZ0), (W + 0.08, 2.67, 1.72)),
                 ("Mullion_Hi", (W + 0.04, 2.63, 1.72), (W + 0.08, 2.67, WZ1))]:
    box(f"Window_{nm}", a, b, M["wood_dark"], cw)
box("Window_Glass", (W + 0.06, WY0, WZ0), (W + 0.065, WY1, WZ1), M["glass"], cw).visible_shadow = False
box("Exterior_Trees", (W + 3.0, -3, -1), (W + 3.1, D + 4, 5), M["trees"], cw).visible_shadow = False
box("Exterior_Sky", (W + 8.0, -8, -2), (W + 8.1, D + 8, 9), M["sky"], cw).visible_shadow = False
box("Pelmet", (W - 0.25, WY0 - 0.45, WZ1 + 0.02), (W, WY1 + 0.45, WZ1 + 0.3), M["curtain"], cw)
box("Curtain_S", (W - 0.18, WY0 - 0.42, 0), (W - 0.05, WY0 - 0.02, WZ1 + 0.02), M["curtain"], cw)
box("Curtain_N", (W - 0.18, WY1 + 0.02, 0), (W - 0.05, WY1 + 0.42, WZ1 + 0.02), M["curtain"], cw)
sh1=box("Sheer_S", (W - 0.04, WY0 - 0.02, 0.05), (W - 0.03, WY0 + 0.28, WZ1), M["sheer"], cw)
sh2=box("Sheer_N", (W - 0.04, WY1 - 0.28, 0.05), (W - 0.03, WY1 + 0.02, WZ1), M["sheer"], cw)

# ================= FURNITURE =================
def club_chair(name, loc, rot, c, upholstery, throw=True):
    e = empty(name, loc, rot, c)
    # local: chair faces -Y
    bevel(box(f"{name}_Base", (-0.42, -0.4, 0.08), (0.42, 0.42, 0.42), upholstery, c, e), 0.04, 3)
    bevel(box(f"{name}_SeatCushion", (-0.3, -0.42, 0.42), (0.3, 0.3, 0.52), upholstery, c, e), 0.05, 3)
    bevel(box(f"{name}_Back", (-0.42, 0.28, 0.42), (0.42, 0.44, 0.98), upholstery, c, e), 0.06, 3)
    bevel(box(f"{name}_Arm_L", (-0.44, -0.4, 0.42), (-0.3, 0.36, 0.7), upholstery, c, e), 0.06, 3)
    bevel(box(f"{name}_Arm_R", (0.3, -0.4, 0.42), (0.44, 0.36, 0.7), upholstery, c, e), 0.06, 3)
    for i, (x, y) in enumerate([(-0.36, -0.34), (0.36, -0.34), (-0.36, 0.36), (0.36, 0.36)]):
        cyl(f"{name}_Foot_{i}", (x, y, 0), 0.025, 0.08, M["wood_dark"], c, 12, e)
    if throw:
        bevel(box(f"{name}_Throw", (-0.3, 0.2, 0.7), (0.38, 0.47, 1.02), M["wool_grey"], c, e), 0.05, 3)
        bevel(box(f"{name}_ThrowDrape", (0.28, -0.1, 0.4), (0.47, 0.4, 0.74), M["wool_grey"], c, e), 0.04, 3)
    return e

def face_toward(src, dst):
    v = Vector(dst) - Vector(src)
    return math.degrees(math.atan2(v.x, -v.y))  # local -Y faces target

# Thinking chair: oxblood leather, angled toward the hearth
TC = (1.15, 2.85, 0)
club_chair("ThinkingChair", TC, face_toward(TC, (2.6, 4.0, 0)), C["05_Station_ThinkingChair"], M["leather"])
st = empty("SideTable_Pedestal", (1.85, 2.45, 0), 0, C["05_Station_ThinkingChair"])
cyl("SideTable_Top", (0, 0, 0.6), 0.24, 0.025, M["wood_mid"], C["05_Station_ThinkingChair"], 48, st)
cyl("SideTable_Column", (0, 0, 0.12), 0.03, 0.48, M["wood_mid"], C["05_Station_ThinkingChair"], 16, st)
cyl("SideTable_Base", (0, 0, 0), 0.18, 0.12, M["wood_mid"], C["05_Station_ThinkingChair"], 24, st, r2=0.05)

# Green armchair by the window
GC = (3.95, 3.45, 0)
club_chair("GreenArmchair", GC, face_toward(GC, (2.4, 2.2, 0)), C["08_Furniture"], M["velvet_green"], throw=False)
gcush = box("GreenArmchair_Cushion", (-0.2, 0.15, 0.52), (0.2, 0.3, 0.85), M["cushion"], C["08_Furniture"],
            bpy.data.objects["GreenArmchair"])
bevel(gcush, 0.05, 3)

def floor_lamp(name, loc, c, power):
    sm = M["shade"] if power else M["shade_off"]
    e = empty(name, loc, 0, c)
    cyl(f"{name}_Base", (0, 0, 0), 0.14, 0.04, M["brass"], c, 24, e)
    cyl(f"{name}_Pole", (0, 0, 0.04), 0.012, 1.45, M["brass"], c, 12, e)
    cyl(f"{name}_Shade", (0, 0, 1.4), 0.24, 0.3, sm, c, 32, e, r2=0.14)
    L = bpy.data.lights.new(f"{name}_Bulb", "POINT")
    L.energy = power; L.color = (1.0, 0.68, 0.38); L.shadow_soft_size = 0.05
    lo = bpy.data.objects.new(f"{name}_Bulb", L); lo.location = (0, 0, 1.5); lo.parent = e
    link(lo, C["10_Lighting"])
    return e

floor_lamp("FloorLamp_Window", (4.45, 3.95, 0), C["08_Furniture"], 25)
floor_lamp("FloorLamp_Bookcase", (3.45, 3.85, 0), C["08_Furniture"], 0)  # off: silhouette only

# Desk station, south of the window, side-lit
cd = C["06_Station_Desk"]
dsk = empty("Desk", (4.2, 1.45, 0), 0, cd)
bevel(box("Desk_Top", (-0.38, -0.7, 0.74), (0.38, 0.7, 0.78), M["wood_mid"], cd, dsk), 0.006)
box("Desk_Apron", (-0.35, -0.67, 0.64), (0.35, 0.67, 0.74), M["wood_mid"], cd, dsk)
for i, (x, y) in enumerate([(-0.33, -0.65), (0.33, -0.65), (-0.33, 0.65), (0.33, 0.65)]):
    box(f"Desk_Leg_{i}", (x - 0.025, y - 0.025, 0), (x + 0.025, y + 0.025, 0.64), M["wood_mid"], cd, dsk)
box("Desk_Paper_A", (-0.22, -0.2, 0.78), (0.0, 0.1, 0.782), M["paper"], cd, dsk).rotation_euler.z = 0.15
box("Desk_Paper_B", (-0.05, -0.05, 0.782), (0.17, 0.25, 0.784), M["paper"], cd, dsk).rotation_euler.z = -0.3
for i in range(4):
    box(f"Desk_BookStack_{i}", (0.05, -0.62 + 0.002 * i, 0.78 + i * 0.045),
        (0.3, -0.3, 0.78 + (i + 1) * 0.045 - 0.003), BOOK_MATS[(i * 3) % 10], cd, dsk).rotation_euler.z = 0.05 * (i - 2)
cyl("Desk_Mug", (-0.2, 0.45, 0.78), 0.042, 0.1, M["ceramic"], cd, 24, dsk)
cyl("Desk_PenPot", (0.2, 0.5, 0.78), 0.04, 0.11, M["brass"], cd, 16, dsk)
cyl("Desk_InkDish", (-0.15, -0.45, 0.78), 0.08, 0.015, M["brass"], cd, 32, dsk)
dch = empty("DeskChair", (3.62, 1.4, 0), 90, cd)
box("DeskChair_Seat", (-0.22, -0.22, 0.44), (0.22, 0.22, 0.48), M["wood_mid"], cd, dch)
bevel(box("DeskChair_Cushion", (-0.2, -0.2, 0.48), (0.2, 0.2, 0.53), M["velvet_green"], cd, dch), 0.02)
box("DeskChair_Back", (-0.22, 0.18, 0.48), (0.22, 0.22, 0.92), M["wood_mid"], cd, dch)
for i, (x, y) in enumerate([(-0.19, -0.19), (0.19, -0.19), (-0.19, 0.19), (0.19, 0.19)]):
    box(f"DeskChair_Leg_{i}", (x - 0.02, y - 0.02, 0), (x + 0.02, y + 0.02, 0.44), M["wood_mid"], cd, dch)

# Puzzle box station: lit curio cabinet on the west wall
cb = C["07_Station_PuzzleBox"]
box("Curio_Carcass_Back", (0, 3.25, 0), (0.03, 3.95, 2.05), M["cab_glow"], cb)
box("Curio_Side_S", (0, 3.22, 0), (0.45, 3.25, 2.05), M["wood_dark"], cb)
box("Curio_Side_N", (0, 3.95, 0), (0.45, 3.98, 2.05), M["wood_dark"], cb)
box("Curio_Base", (0, 3.22, 0), (0.45, 3.98, 0.9), M["wood_dark"], cb)
box("Curio_Top", (0, 3.2, 2.05), (0.48, 4.0, 2.12), M["wood_dark"], cb)
box("Curio_Shelf", (0.03, 3.25, 1.45), (0.42, 3.95, 1.47), M["wood_dark"], cb)
bevel(box("PuzzleBox_HERO", (0.12, 3.46, 0.9), (0.3, 3.68, 1.04), M["box_hero"], cb), 0.004)
cyl("Curio_Lamp_Base", (0.22, 3.82, 0.9), 0.04, 0.22, M["brass"], cb, 16)
cyl("Curio_Lamp_Shade", (0.22, 3.82, 1.08), 0.09, 0.12, M["shade"], cb, 24, r2=0.05)
L = bpy.data.lights.new("Curio_Bulb", "POINT"); L.energy = 12; L.color = (1.0, 0.65, 0.35); L.shadow_soft_size = 0.03
lo = bpy.data.objects.new("Curio_Bulb", L); lo.location = (0.22, 3.82, 1.15); link(lo, C["10_Lighting"])

# Sideboard + etchings on the west wall
box("Sideboard", (0, 1.2, 0), (0.45, 2.5, 0.85), M["wood_dark"], C["08_Furniture"])
for i, y in enumerate([1.45, 1.85, 2.25]):
    box(f"Etching_W_{i}", (0, y - 0.15, 1.45), (0.02, y + 0.15, 1.8), M["frame_etch"], C["09_Props"])
    box(f"EtchingFrame_W_{i}", (0, y - 0.18, 1.42), (0.015, y + 0.18, 1.83), M["wood_dark"], C["09_Props"])
for i, x in enumerate([1.2, 1.7, 2.2]):
    box(f"Etching_S_{i}", (x - 0.15, 0, 1.5), (x + 0.15, 0.02, 1.8), M["frame_etch"], C["09_Props"])
    box(f"EtchingFrame_S_{i}", (x - 0.18, 0, 1.47), (x + 0.18, 0.015, 1.83), M["wood_dark"], C["09_Props"])
box("Console_S", (1.0, 0, 0), (2.4, 0.35, 0.8), M["wood_mid"], C["08_Furniture"])

# Rug
box("Rug_Persian", (0.75, 0.85, 0), (4.25, 3.6, 0.012), M["rug"], C["08_Furniture"])

# ================= LIGHTING =================
sun = bpy.data.lights.new("Sun_GoldenHour", "SUN")
sun.energy = 12.0
sun.color = (1.0, 0.70, 0.42)
sun.angle = math.radians(0.6)
so = bpy.data.objects.new("Sun_GoldenHour", sun)
travel = Vector((-0.86, -0.36, -0.30)).normalized()   # light travels west and slightly south, low
so.rotation_euler = travel.to_track_quat("-Z", "Y").to_euler()
link(so, C["10_Lighting"])

world = bpy.data.worlds.new("World_DimWarm")
world.use_nodes = True
world.node_tree.nodes["Background"].inputs["Color"].default_value = (0.35, 0.28, 0.2, 1)
world.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.08
scene.world = world

# ================= ATMOSPHERE (preview only; on web this becomes shaft cards + dust particles) =================
vol = box("Atmosphere_Volume_PREVIEWONLY", (0.02, 0.02, 0.02), (W - 0.06, D - 0.02, H - 0.02),
          bpy.data.materials.new("M_dust_haze"), C["12_Atmosphere"])
vm = vol.data.materials[0]; vm.use_nodes = True
nt = vm.node_tree; nt.nodes.remove(nt.nodes["Principled BSDF"])
pv = nt.nodes.new("ShaderNodeVolumePrincipled")
pv.inputs["Density"].default_value = 0.014
pv.inputs["Color"].default_value = (1.0, 0.9, 0.78, 1)
pv.inputs["Anisotropy"].default_value = 0.55
nt.links.new(pv.outputs[0], nt.nodes["Material Output"].inputs["Volume"])
vol.visible_shadow = False

# ================= CAMERA STATIONS (portrait 9:16, mobile-first) =================
def cam(name, loc, target, lens):
    cd_ = bpy.data.cameras.new(name)
    cd_.lens = lens; cd_.sensor_fit = "AUTO"; cd_.clip_start = 0.05
    o = bpy.data.objects.new(name, cd_)
    o.location = loc
    o.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
    link(o, C["11_Cameras"])
    return o

cams = [
    cam("CAM_00_Overview", (0.45, 0.35, 1.55), (2.9, 3.9, 1.05), 15),
    cam("CAM_01_ThinkingChair", (0.75, 1.95, 1.35), (2.5, 4.1, 1.05), 24),
    cam("CAM_02_Desk", (3.45, 0.75, 1.55), (4.25, 1.55, 0.78), 26),
    cam("CAM_03_PuzzleBox", (1.25, 3.0, 1.35), (0.2, 3.6, 0.98), 40),
]
scene.camera = cams[0]

# ================= RENDER SETTINGS =================
scene.render.engine = "CYCLES"
scene.cycles.device = "CPU"
scene.cycles.samples = 64
scene.cycles.use_denoising = True
scene.cycles.max_bounces = 6
scene.render.resolution_x, scene.render.resolution_y = 1080, 1920
scene.render.resolution_percentage = 50
scene.view_settings.view_transform = "AgX"
scene.view_settings.look = "AgX - Punchy" if "AgX - Punchy" in [l.identifier for l in
    bpy.types.ColorManagedViewSettings.bl_rna.properties["look"].enum_items_static] else "None"
scene.view_settings.exposure = 1.0
scene.unit_settings.system = "METRIC"

bpy.ops.wm.save_as_mainfile(filepath=OUT)
print("saved", OUT, len(bpy.data.objects), "objects")
