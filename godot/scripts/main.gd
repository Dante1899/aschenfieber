extends Node3D
## Baut die Welt aus dem exportierten Kapitel: Geometrie, Kollision, Himmel, Sonne, Bildeffekte, Spielfigur.
## Befehlszeile (nach "--"):  --bilder=<Ordner>  schreibt Vergleichsbilder und beendet;  --einfach  ohne aufwendige Lichtrechnung

const PlayerScript := preload("res://scripts/player.gd")

var meta: Dictionary = {}
var player: CharacterBody3D
var sun: DirectionalLight3D
var env: Environment
var info: Label
var shots_dir := ""
var simple := false

func _ready() -> void:
	for a in OS.get_cmdline_user_args():
		if a.begins_with("--bilder="): shots_dir = a.substr(9)
		if a == "--einfach": simple = true
	var txt := FileAccess.get_file_as_string("res://level/kapitel0.json")
	var parsed: Variant = JSON.parse_string(txt)
	if parsed is Dictionary: meta = parsed
	_actions()
	_environment()
	_level()
	_player()
	_hud()
	if shots_dir != "":
		_shots()
	else:
		Input.mouse_mode = Input.MOUSE_MODE_CAPTURED

func _actions() -> void:
	var keys := {"vor": [KEY_W, KEY_UP], "zurueck": [KEY_S, KEY_DOWN], "links": [KEY_A, KEY_LEFT], "rechts": [KEY_D, KEY_RIGHT], "springen": [KEY_SPACE], "rennen": [KEY_SHIFT]}
	for name in keys:
		if not InputMap.has_action(name): InputMap.add_action(name)
		for k in keys[name]:
			var e := InputEventKey.new()
			e.physical_keycode = k
			InputMap.action_add_event(name, e)

func _vec(a: Variant, fallback: Vector3) -> Vector3:
	if a is Array and a.size() >= 3: return Vector3(a[0], a[1], a[2])
	return fallback

func _environment() -> void:
	var th: Dictionary = meta.get("theme", {})
	var sun_dir := _vec(th.get("sunDir"), Vector3(0.42, 0.741, 0.524)).normalized()
	var sc := _vec(th.get("sunCol"), Vector3(1.0, 0.94, 0.85))
	env = Environment.new()
	# Himmel: Rundumaufnahme mit vollem Helligkeitsumfang; sie beleuchtet die Szene mit
	var sky := Sky.new()
	var pano := PanoramaSkyMaterial.new()
	pano.panorama = load("res://sky/sky_day_4k.hdr")
	pano.energy_multiplier = 1.0
	sky.sky_material = pano
	sky.radiance_size = Sky.RADIANCE_SIZE_256
	env.background_mode = Environment.BG_SKY
	env.sky = sky
	# Die Aufnahme so drehen, dass ihre Sonne (bei 59,57 % der Bildbreite) in der Lichtrichtung steht
	var theta := (0.5957 - 0.5) * TAU
	var phi := atan2(sun_dir.x, -sun_dir.z)
	env.sky_rotation = Vector3(0.0, theta - phi, 0.0)
	env.ambient_light_source = Environment.AMBIENT_SOURCE_SKY
	env.ambient_light_sky_contribution = 1.0
	env.ambient_light_energy = 0.4
	env.reflected_light_source = Environment.REFLECTION_SOURCE_SKY
	env.tonemap_mode = Environment.TONE_MAPPER_AGX
	env.tonemap_exposure = 0.72
	env.tonemap_white = 6.0
	if not simple:
		env.sdfgi_enabled = true
		env.sdfgi_use_occlusion = true
		env.sdfgi_cascades = 6
		env.sdfgi_min_cell_size = 0.2
		env.sdfgi_energy = 1.0
		env.sdfgi_y_scale = Environment.SDFGI_Y_SCALE_75_PERCENT
		env.ssao_enabled = true
		env.ssao_radius = 1.2
		env.ssao_intensity = 2.2
		env.ssil_enabled = true
		env.ssr_enabled = true
		env.ssr_max_steps = 48
		env.volumetric_fog_enabled = true
		env.volumetric_fog_density = 0.0016
		env.volumetric_fog_albedo = Color(0.9, 0.93, 1.0)
		env.volumetric_fog_anisotropy = 0.65
		env.volumetric_fog_length = 160.0
		env.volumetric_fog_gi_inject = 1.0
		env.volumetric_fog_ambient_inject = 0.0
		env.volumetric_fog_sky_affect = 0.1
	env.glow_enabled = true
	env.glow_intensity = 0.5
	env.glow_bloom = 0.04
	env.glow_hdr_threshold = 1.2
	env.fog_enabled = true
	env.fog_light_color = Color(0.72, 0.8, 0.9)
	env.fog_density = 0.0007
	env.fog_aerial_perspective = 0.7
	env.fog_sky_affect = 0.0
	env.adjustment_enabled = true
	env.adjustment_contrast = 1.06
	env.adjustment_saturation = 1.04
	var we := WorldEnvironment.new()
	we.environment = env
	add_child(we)
	sun = DirectionalLight3D.new()
	sun.light_color = Color(sc.x, sc.y, sc.z)
	sun.light_energy = 2.2
	sun.light_angular_distance = 0.6
	sun.shadow_enabled = true
	sun.directional_shadow_mode = DirectionalLight3D.SHADOW_PARALLEL_4_SPLITS
	sun.directional_shadow_max_distance = 170.0
	sun.directional_shadow_blend_splits = true
	sun.shadow_bias = 0.04
	sun.shadow_normal_bias = 1.6
	sun.light_volumetric_fog_energy = 1.0
	add_child(sun)
	sun.look_at_from_position(sun_dir * 100.0, Vector3.ZERO, Vector3.UP)

func _level() -> void:
	var packed: PackedScene = load("res://level/kapitel0.glb")
	if packed == null:
		push_error("Kapitel fehlt: res://level/kapitel0.glb")
		return
	var lv := packed.instantiate()
	lv.name = "Kapitel"
	add_child(lv)
	var n := {"flaechen": 0, "fest": 0}
	_prepare(lv, n)
	print("Kapitel geladen: ", n)

func _prepare(node: Node, n: Dictionary) -> void:
	if node is MeshInstance3D:
		var mi := node as MeshInstance3D
		n["flaechen"] += 1
		var solid := mi.mesh != null
		if mi.mesh != null:
			for s in mi.mesh.get_surface_count():
				var m := mi.mesh.surface_get_material(s)
				if m is BaseMaterial3D:
					var bm := m as BaseMaterial3D
					if bm.transparency != BaseMaterial3D.TRANSPARENCY_DISABLED: solid = false
					bm.texture_filter = BaseMaterial3D.TEXTURE_FILTER_LINEAR_WITH_MIPMAPS_ANISOTROPIC
		if solid:
			mi.create_trimesh_collision()
			n["fest"] += 1
		else:
			mi.gi_mode = GeometryInstance3D.GI_MODE_DISABLED
			mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_ON
	for c in node.get_children():
		_prepare(c, n)

func _player() -> void:
	player = CharacterBody3D.new()
	player.set_script(PlayerScript)
	var st: Array = meta.get("start", [0.0, 0.0, 0.0])
	player.position = Vector3(st[0], 0.3, st[1])
	player.rotation.y = st[2]
	add_child(player)

func _hud() -> void:
	var layer := CanvasLayer.new()
	add_child(layer)
	info = Label.new()
	info.position = Vector2(24, 18)
	info.add_theme_font_size_override("font_size", 18)
	info.add_theme_color_override("font_color", Color(1, 1, 1, 0.85))
	info.add_theme_color_override("font_shadow_color", Color(0, 0, 0, 0.8))
	info.text = "ASCHENFIEBER · Vorschau der Godot-Fassung\nW A S D gehen · Maus umsehen · Leertaste springen · Umschalt rennen · F1 Bildrate · Esc Maus freigeben · F8 beenden"
	layer.add_child(info)
	if shots_dir != "": info.visible = false

var show_fps := false
func _unhandled_input(e: InputEvent) -> void:
	if e is InputEventKey and e.pressed and not e.echo:
		if e.keycode == KEY_ESCAPE:
			Input.mouse_mode = Input.MOUSE_MODE_VISIBLE if Input.mouse_mode == Input.MOUSE_MODE_CAPTURED else Input.MOUSE_MODE_CAPTURED
		elif e.keycode == KEY_F1:
			show_fps = not show_fps
		elif e.keycode == KEY_F8:
			get_tree().quit()
	if e is InputEventMouseButton and e.pressed and Input.mouse_mode != Input.MOUSE_MODE_CAPTURED and shots_dir == "":
		Input.mouse_mode = Input.MOUSE_MODE_CAPTURED

func _process(_dt: float) -> void:
	if show_fps and info != null:
		var vs := get_viewport().get_visible_rect().size
		info.text = "%d Bilder/s · %d × %d" % [Engine.get_frames_per_second(), int(vs.x), int(vs.y)]

# Vergleichsbilder: feste Standpunkte (Spalte, Zeile der Karte, Blickrichtung in Grad, Neigung in Grad)
func _shots() -> void:
	var views := [[11, 58, -45, 5], [10, 64, 0, 4], [30, 46, 20, 8], [57, 41, 90, 3]]
	var wait := 16
	for a in OS.get_cmdline_user_args():
		if a.begins_with("--warten="): wait = int(a.substr(9))
	DirAccess.make_dir_recursive_absolute(shots_dir)
	player.set_physics_process(false)
	var i := 0
	for v in views:
		player.position = Vector3(v[0] * 3.0 + 1.5, 0.05, v[1] * 3.0 + 1.5)
		player.rotation.y = deg_to_rad(v[2])
		player.pitch = deg_to_rad(v[3])
		player.cam.rotation.x = player.pitch
		for f in wait:
			await get_tree().process_frame
		await RenderingServer.frame_post_draw
		var img := get_viewport().get_texture().get_image()
		i += 1
		img.save_png("%s/godot-%d.png" % [shots_dir, i])
		print("Bild ", i)
	get_tree().quit()
