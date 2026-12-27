extends CharacterBody3D
## Spielfigur in der Ego-Ansicht: gehen, rennen, springen, umsehen.

const WALK := 4.3
const SPRINT := 6.8
const JUMP := 4.7
const GRAVITY := 13.0
const EYE := 1.62

var cam: Camera3D
var pitch := 0.0
var bob := 0.0
var sens := 0.0022

func _ready() -> void:
	var shape := CollisionShape3D.new()
	var cap := CapsuleShape3D.new()
	cap.radius = 0.34
	cap.height = 1.78
	shape.shape = cap
	shape.position.y = 0.89
	add_child(shape)
	cam = Camera3D.new()
	cam.position.y = EYE
	cam.fov = 72.0
	cam.near = 0.06
	cam.far = 600.0
	add_child(cam)
	cam.make_current()
	floor_snap_length = 0.35
	floor_max_angle = deg_to_rad(50.0)
	max_slides = 5

func look(dx: float, dy: float) -> void:
	rotation.y -= dx * sens
	pitch = clampf(pitch - dy * sens, -1.45, 1.45)
	cam.rotation.x = pitch

func _unhandled_input(e: InputEvent) -> void:
	if e is InputEventMouseMotion and Input.mouse_mode == Input.MOUSE_MODE_CAPTURED:
		look(e.relative.x, e.relative.y)

func _physics_process(dt: float) -> void:
	var dir := Vector3.ZERO
	var f := -global_transform.basis.z
	var r := global_transform.basis.x
	if Input.is_action_pressed("vor"): dir += f
	if Input.is_action_pressed("zurueck"): dir -= f
	if Input.is_action_pressed("rechts"): dir += r
	if Input.is_action_pressed("links"): dir -= r
	dir.y = 0.0
	dir = dir.normalized()
	var speed := SPRINT if Input.is_action_pressed("rennen") else WALK
	var grip := 12.0 if is_on_floor() else 2.5
	velocity.x = lerpf(velocity.x, dir.x * speed, clampf(grip * dt, 0.0, 1.0))
	velocity.z = lerpf(velocity.z, dir.z * speed, clampf(grip * dt, 0.0, 1.0))
	if is_on_floor():
		if Input.is_action_just_pressed("springen"): velocity.y = JUMP
	else:
		velocity.y -= GRAVITY * dt
	move_and_slide()
	# leichtes Wippen beim Gehen
	var hs := Vector2(velocity.x, velocity.z).length()
	if is_on_floor() and hs > 0.5: bob += dt * hs * 1.9
	cam.position.y = EYE + sin(bob) * 0.022 * minf(1.0, hs / WALK)
