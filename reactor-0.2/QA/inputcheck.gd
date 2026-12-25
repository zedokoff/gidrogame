extends SceneTree

var game
func _initialize():
	call_deferred("go")
func key(code,press=true):
	var e=InputEventKey.new()
	e.physical_keycode=code
	e.keycode=code
	e.pressed=press
	Input.parse_input_event(e)
	Input.flush_buffered_events()
func tap(code):
	key(code)
	key(code,false)
func go():
	game=load("res://main.tscn").instantiate()
	root.add_child(game)
	await physics_frame
	var path="user://temporary_qa02.cfg"
	game.profile.read_data(path)
	tap(KEY_ENTER)
	await physics_frame
	assert(game.state=="play")
	key(KEY_W)
	for i in range(18): await physics_frame
	assert(game.hero.position.z<11)
	key(KEY_SHIFT)
	await physics_frame
	await physics_frame
	assert(game.dash>0.0)
	key(KEY_SHIFT,false)
	key(KEY_W,false)
	var pos=game.hero.position
	tap(KEY_ESCAPE)
	for j in range(20): await physics_frame
	assert(game.hero.position==pos and game.state=="pause")
	tap(KEY_BRACKETRIGHT)
	tap(KEY_EQUAL)
	tap(KEY_M)
	tap(KEY_B)
	assert(game.profile.music_level==2 and game.muted and game.profile.fov==76)
	tap(KEY_F2)
	assert(game.state=="training")
	tap(KEY_LEFT)
	assert(game.training==9)
	tap(KEY_ENTER)
	assert(game.stage==9 and game.practice)
	tap(KEY_2)
	assert(game.gun==1)
	tap(KEY_ESCAPE)
	tap(KEY_F2)
	tap(KEY_ESCAPE)
	assert(game.state=="menu")
	await physics_frame
	tap(KEY_ENTER)
	assert(game.stage==0 and not game.practice)
	var restore=load("res://profile.gd").new()
	restore.read_data(path)
	assert(restore.active and restore.checkpoint==0 and restore.fov==76 and restore.silence and restore.music_level==2)
	DirAccess.remove_absolute(ProjectSettings.globalize_path(path))
	AudioServer.set_bus_mute(0,false)
	print("INPUT OK: start movement dash pause settings training weapon resume profile")
	quit()
