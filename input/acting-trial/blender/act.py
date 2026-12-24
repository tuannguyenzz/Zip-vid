# blender -b --factory-startup --python-exit-code 1 --python act.py -- <rig.glb> <performance.json> <out.glb>
# Dựng khung điều khiển IK trên bộ xương, đặt khóa hình theo performance.json, để Blender nội suy rồi xuất GLB. Khung 0 là dáng nghỉ.
import bpy, json, sys, math
from mathutils import Matrix, Vector, Quaternion
from bpy_extras import anim_utils
rig_file, perf_file, out_file = sys.argv[sys.argv.index('--') + 1:]
P = json.load(open(perf_file, encoding='utf8')); FPS = 48; LEAD = 4
bpy.ops.wm.read_factory_settings(use_empty=True); S = bpy.context.scene; S.render.fps = FPS
bpy.ops.import_scene.gltf(filepath=rig_file, bone_heuristic='TEMPERANCE')
arm = next(o for o in S.objects if o.type == 'ARMATURE'); rest_action = next(a for a in bpy.data.actions if a.name.startswith('A_TPose'))
arm.animation_data.action = rest_action
if hasattr(arm.animation_data, 'action_slot') and arm.animation_data.action_slot is None: arm.animation_data.action_slot = rest_action.slots[0]
for t in list(arm.animation_data.nla_tracks): arm.animation_data.nla_tracks.remove(t)
S.frame_set(1); bpy.context.view_layer.update()
W = lambda b: arm.matrix_world @ arm.pose.bones[b].matrix
rest = {b.name: W(b.name).copy() for b in arm.pose.bones}; local = {b.name: b.matrix_basis.copy() for b in arm.pose.bones}
arm.animation_data_clear()
for b in arm.pose.bones: b.matrix_basis = local[b.name]
at = lambda b: rest[b].to_translation()
C = Matrix(((1, 0, 0), (0, 0, -1), (0, 1, 0))); to_b = lambda v: C @ Vector(v)                 # trục của phim (x, y lên, z về máy) -> trục Blender
turn = lambda g, x, n: (C @ (Matrix.Rotation(math.radians(g), 3, 'X') @ Matrix.Rotation(math.radians(x), 3, 'Y') @ Matrix.Rotation(math.radians(n), 3, 'Z')) @ C.transposed()).to_quaternion()
K = ((at('thigh_l') - at('calf_l')).length + (at('calf_l') - at('foot_l')).length) / 0.439          # mét cho một chiều cao người
def empty(name, matrix, parent=None):
    o = bpy.data.objects.new(name, None); S.collection.objects.link(o); o.rotation_mode = 'QUATERNION'
    if parent: o.parent = parent; bpy.context.view_layer.update(); o.matrix_parent_inverse = parent.matrix_world.inverted()
    o.matrix_world = matrix; bpy.context.view_layer.update(); return o
T = lambda p: Matrix.Translation(p)
def copy_rot(bone, target, k=1.0): c = arm.pose.bones[bone].constraints.new('COPY_ROTATION'); c.target = target; c.influence = k; return c
root = empty('hips', T(at('pelvis'))); e = empty('hips_bone', rest['pelvis'], root); c = arm.pose.bones['pelvis'].constraints.new('COPY_TRANSFORMS'); c.target = e; c.target_space = c.owner_space = 'WORLD'
chest = empty('chest', T(at('spine_01')), root); head = empty('head', T(at('neck_01')), chest)
for b, k in (('spine_01', .34), ('spine_02', .5), ('spine_03', 1)): copy_rot(b, empty(b + '_r', rest[b], chest), k)
for b, k in (('neck_01', .45), ('Head', 1)): copy_rot(b, empty(b + '_r', rest[b], head), k)
hand, pole, foot = {}, {}, {}
for s in 'lr':
    hand[s] = empty('hand_' + s, T(at('hand_' + s))); pole[s] = empty('elbow_' + s, T(at('lowerarm_' + s))); foot[s] = empty('foot_' + s, T(at('foot_' + s)))
    copy_rot('hand_' + s, empty('hand_r_' + s, rest['hand_' + s], hand[s])); copy_rot('foot_' + s, empty('foot_r_' + s, rest['foot_' + s], foot[s]))
    knee = empty('knee_' + s, T(at('calf_' + s) + Vector((0.02 * (1 if s == 'l' else -1), -1.2, 0)))); knee.parent = root; bpy.context.view_layer.update(); knee.matrix_world = T(at('calf_' + s) + Vector((0.02, -1.2, 0) if s == 'l' else (-0.02, -1.2, 0)))
    for bone, target, p, joint in (('lowerarm_', hand[s], pole[s], 'lowerarm_'), ('calf_', foot[s], knee, 'calf_')):
        c = arm.pose.bones[bone + s].constraints.new('IK'); c.target = target; c.pole_target = p; c.chain_count = 2; c.iterations = 200
        keep = p.matrix_world.copy(); probe = keep.translation + (Vector((0, .5, -.2)) if bone == 'lowerarm_' else Vector((0, 0, 0))); p.matrix_world = T(probe); keep_t = target.matrix_world.copy()
        a, b_ = at(('upperarm_' if bone == 'lowerarm_' else 'thigh_') + s), target.matrix_world.translation.copy(); target.matrix_world = T(a.lerp(b_, .8)); best = None
        for i in range(24):                                                                                   # góc cực phụ thuộc trục xương nhập vào: dò góc cho khuỷu, gối gần cực nhất
            c.pole_angle = math.radians(i * 15 - 180); bpy.context.view_layer.update(); d = (W(joint + s).translation - probe).length
            if best is None or d < best[0]: best = (d, c.pole_angle)
        c.pole_angle = best[1]; target.matrix_world = keep_t; p.matrix_world = keep; bpy.context.view_layer.update()

fr = lambda t, lag=0: LEAD + (t + lag) * FPS
home = {o: o.matrix_world.translation.copy() for o in (root, *hand.values(), *foot.values())}; last = {}
def key(o, path, value, f, how):
    if path == 'rotation_quaternion':
        q = Quaternion(value); p = last.get(o.name)
        if p and p.dot(q) < 0: q = -q
        last[o.name] = q; value = q
    setattr(o, path, value); o.keyframe_insert(path, frame=f); styles.append((o, path, f, how))
styles = []
frame3 = lambda f, n: Matrix((f, n, f.cross(n))).transposed()
rest_hand = {}
for s in 'lr':
    k = 1 if s == 'l' else -1; f = (at('middle_01_' + s) - at('hand_' + s)).normalized(); n = ((at('pinky_01_' + s) - at('index_01_' + s)).cross(f) * k).normalized(); rest_hand[s] = (f, n)
def place(v): b = to_b(v) * K; return Vector((b.x, b.y, b.z))
ground = Vector((0, at('foot_l').y, 0))
for k in P['hips']: key(root, 'location', home[root] + to_b(k[1][:3]) * K, fr(k[0]), k[2:]); key(root, 'rotation_quaternion', turn(*k[1][3:]), fr(k[0]), k[2:])
for name, o, lag in (('chest', chest, .02), ('head', head, .05)):
    for k in P[name]: key(o, 'rotation_quaternion', turn(*k[1]), fr(k[0], lag), k[2:])
for s in 'lr':
    for k in P['hand_' + s]:
        d = k[1]; f = fr(k[0], .04); key(hand[s], 'location', place(d['at']) + ground, f, k[2:]); key(pole[s], 'location', place(d['elbow']) + ground, f, k[2:])
        F = to_b(d['dir']).normalized(); N = to_b(d['palm']); N = (N - F * N.dot(F)).normalized(); f0, n0 = rest_hand[s]
        key(hand[s], 'rotation_quaternion', (frame3(F, N) @ frame3(f0, n0).transposed()).to_quaternion(), fr(k[0], .07), k[2:])
        curl = d.get('curl', .2); curl = curl if isinstance(curl, list) else [curl] * 5
        for i, g in enumerate(('index', 'middle', 'ring', 'pinky', 'thumb')):
            for j in ('01', '02', '03'):
                b = arm.pose.bones[f'{g}_{j}_{s}']; r = rest[b.name].to_quaternion(); ax = n0.cross(f0) if g != 'thumb' else f0.cross((at('pinky_01_' + s) - at('index_01_' + s)).normalized().cross(f0)); ang = math.radians((72 if g != 'thumb' else 28) * curl[i]) * -1
                local_ax = r.inverted() @ ax.normalized(); b.rotation_mode = 'QUATERNION'; b.rotation_quaternion = local[b.name].to_quaternion() @ Quaternion(local_ax, ang); b.keyframe_insert('rotation_quaternion', frame=fr(k[0], .06 + .012 * i))
    sign = 1 if s == 'l' else -1
    for k in P['foot_' + s]: x, z, lift, pitch, out = k[1]; key(foot[s], 'location', Vector((sign * x * K, home[foot[s]].y - z * K, home[foot[s]].z + lift * K)), fr(k[0]), k[2:]); key(foot[s], 'rotation_quaternion', turn(pitch, sign * out, 0), fr(k[0]), k[2:])

def curves(o): return anim_utils.action_get_channelbag_for_slot(o.animation_data.action, o.animation_data.action_slot).fcurves
modes = {(o.name, p, round(f, 3)): h for o, p, f, h in styles}
for o in (root, chest, head, *hand.values(), *pole.values(), *foot.values()):
    for fc in curves(o):
        pts = [(p.co.x, p.co.y) for p in fc.keyframe_points]
        for (x0, y0), (x1, y1) in zip(pts, pts[1:]):                                                              # vượt đích 9% rồi lắng về; vẫn tăng tốc từ 0 nên không giật như kiểu BACK có sẵn
            if 'back' in modes.get((o.name, fc.data_path, round(x1, 3)), []): fc.keyframe_points.insert(x0 + (x1 - x0) * .74, y1 + (y1 - y0) * .09)
        for p in fc.keyframe_points: p.interpolation = 'BEZIER'; p.handle_left_type = p.handle_right_type = 'AUTO_CLAMPED'
        fc.update()
    if o in (chest, head):                                                                                        # người sống không đứng im tuyệt đối
        for i, fc in enumerate(curves(o)):
            if fc.data_path == 'rotation_quaternion' and fc.array_index: m = fc.modifiers.new('NOISE'); m.scale = 34; m.strength = .02; m.phase = 7 * i + (40 if o is head else 0); m.blend_type = 'ADD'
end = round(fr(P['duration'])); S.frame_start, S.frame_end = 0, end
bpy.context.view_layer.objects.active = arm; arm.select_set(True); bpy.ops.object.mode_set(mode='POSE'); bpy.ops.pose.select_all(action='SELECT')
bpy.ops.nla.bake(frame_start=LEAD, frame_end=end, step=1, only_selected=False, visual_keying=True, clear_constraints=True, clear_parents=False, use_current_action=False, bake_types={'POSE'})
act = arm.animation_data.action; act.name = 'performance'
for b in arm.pose.bones:                                                                                          # khung 0: dáng nghỉ để bộ nhập lấy mốc
    b.matrix_basis = local[b.name]
    for path in ('location', 'rotation_quaternion' if b.rotation_mode == 'QUATERNION' else 'rotation_euler', 'scale'): b.keyframe_insert(path, frame=0); b.keyframe_insert(path, frame=1)
bpy.ops.object.mode_set(mode='OBJECT')
for a in list(bpy.data.actions):
    if a != act: bpy.data.actions.remove(a)
for o in list(S.objects):
    if o != arm: bpy.data.objects.remove(o, do_unlink=True)
bpy.ops.export_scene.gltf(filepath=out_file, export_format='GLB', export_animations=True, export_force_sampling=True, export_frame_range=False, export_optimize_animation_size=False, export_def_bones=False)
print('XUAT', out_file, 'khung', end, 'K', round(K, 3))
