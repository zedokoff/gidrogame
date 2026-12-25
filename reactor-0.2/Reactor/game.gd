extends Node3D
const INK="241735"
const GOLD="ffb629"
const TEAL="37f5ed"
const PINK="ff2267"
const NAMES=["Ворота каньона","Стальной коридор","Затопленная оранжерея","Литейный цех","Экспресс на закате","Полярная станция","Мастерская","Неоновый переулок","Токсичные катакомбы","Король реактора"]
var hero=CharacterBody3D.new()
var eye=Camera3D.new()
var hud=preload("res://hud.gd").new()
var world
var shapes={}
var effects=[]
var music=AudioStreamPlayer.new()
var duck=null
var cover_hint=0.0
var mats={}
var panels=preload("res://panels.gd").new()
var enemies=[]
var shots=[]
var debris=[]
var items=[]
var stage=0
var state="menu"
var hp=100
var armor=40
var gun=0
var swap=0.0
var clips=[8,24]
var ammo=8
var reload=0.0
var cool=0.0
var hurt=0.0
var hit=0.0
var dash=0.0
var time=0.0
var sway=0.0
var score=0
var saved=[100,40,0,0]
var upgrade=0
var key=false
var width=10
var door
var opened=false
var notice=""
var ttl=0.0
var sens=0.0025
var test=false
var pilot=null
var muted=false
var profile=preload("res://profile.gd").new()
const MODES=["Разведка","Штурм","Перегрузка"]
var challenge=1
var new_game=false
var practice=false
var training=0
var training_time=0.0
var training_fails=0
var charge=1.0
var arc_flash=0.0
var last_target=Vector3.ZERO
var last_hazard=0.0
var warning=0.0
var previous_record=0
var plasma=0.0
var spawn_flash=0.0
var phase=0
var water=[]
var beam=[]
var boss_clock=0.0
var beam_x=0.0

func _ready():
	for j in range(3): effects.append(load("res://f%d.wav"%j))
	add_child(hero)
	var c=CollisionShape3D.new()
	c.shape=CapsuleShape3D.new()
	c.shape.radius=0.35
	c.shape.height=1.75
	c.position.y=0.88
	hero.add_child(c)
	hero.add_child(eye)
	eye.position.y=1.48
	if OS.get_cmdline_user_args().is_empty():
		profile.read_data()
	sens=profile.sensitivity
	muted=profile.silence
	AudioServer.set_bus_mute(0,muted)
	eye.fov=profile.fov
	challenge=profile.difficulty
	add_child(music)
	if DisplayServer.get_name()!="headless" or "--music-check" in OS.get_cmdline_user_args():
		music.stream=load("res://drive.ogg")
		music.stream.loop=true
		music.volume_db=-38
		music.play()
		mix_music()
	eye.near=0.04
	hud.g=self
	add_child(hud)
	build()
	test="--check" in OS.get_cmdline_user_args()
	if test: run_checks()
	if "--weapons" in OS.get_cmdline_user_args(): weapons_check()
	if "--campaign" in OS.get_cmdline_user_args():
		pilot=preload("res://pilot.gd").new()
		pilot.start(self)
	if "--music-check" in OS.get_cmdline_user_args():
		assert(music.playing and music.stream.get_length()>44.0)
		print("LOOP ", music.stream.get_length()," ",music.stream.loop)
		music.seek(music.stream.get_length()-0.45)
		await get_tree().create_timer(1.35).timeout
		print("ACTIVE ",music.playing," position ",music.get_playback_position())
		music.stop()
		await get_tree().create_timer(0.35).timeout
		get_tree().quit()
	if "--audit" in OS.get_cmdline_user_args(): audit()
	if "--training" in OS.get_cmdline_user_args(): training_check()
	if "--verify" in OS.get_cmdline_user_args(): verify_features()
	if "--walk" in OS.get_cmdline_user_args():
		test=true
		traverse()
	if "--bot" in OS.get_cmdline_user_args():
		test=true
		bot()

func node(p,parent):
	var n=Node3D.new()
	parent.add_child(n)
	n.position=p
	return n

func box(parent,p,s,col,solid=false,lit=true):
	var a=MeshInstance3D.new()
	# Only cache frequently reused dimensions. Particle geometry has random sizes.
	if shapes.has(s):
		a.mesh=shapes[s]
	else:
		a.mesh=BoxMesh.new()
		a.mesh.size=s
		if shapes.size()<850 and (solid or parent!=world or s.x>=0.25 and s.y>=0.01):
			shapes[s]=a.mesh
	var k=col+str(lit)
	if not mats.has(k):
		var m=StandardMaterial3D.new()
		m.albedo_color=Color(col)
		if not lit: m.shading_mode=BaseMaterial3D.SHADING_MODE_UNSHADED
		m.specular_mode=BaseMaterial3D.SPECULAR_DISABLED
		mats[k]=m
	a.material_override=mats[k]
	parent.add_child(a)
	a.position=p
	if solid:
		var b=StaticBody3D.new()
		var c=CollisionShape3D.new()
		c.shape=BoxShape3D.new()
		c.shape.size=s
		b.add_child(c)
		a.add_child(b)
	return a

func build():
	if world:
		remove_child(world)
		world.queue_free()
	world=node(Vector3.ZERO,self)
	enemies.clear()
	shots.clear()
	items.clear()
	debris.clear()
	water.clear()
	beam.clear()
	boss_clock=0
	key=false
	opened=false
	if stage<3 or stage==6: gun=0
	clips=[8,24]
	swap=0
	ammo=capacity()
	cool=0
	hit=0
	hurt=0
	dash=0
	reload=0
	time=0
	charge=1
	arc_flash=0
	warning=0
	cover_hint=0
	spawn_flash=0
	last_hazard=0
	plasma=0.0
	eye.fov=profile.fov
	sway=0.0
	hero.position=Vector3(0,0.05,12)
	hero.velocity=Vector3.ZERO
	hero.rotation=Vector3.ZERO
	eye.rotation.x=0
	seed(228+stage)
	width=[10,5,10,9,6,11,7,6,9,12][stage]
	var sky=["35cbee","191338","53dedf","842343","ff9079","131e5c","ffa95a","171340","381d4e","32cafa"][stage]
	var base=["dc5843","383d72","efe0bd","572449","33849a","424f97","306070","382260","684775","535792"][stage]
	var floorcol=["ffbd69","555f94","ffe3ae","583a60","28979e","cfe3ff","c57359","434078","9c7095","ada9c8"][stage]
	var accent=[GOLD,"ff7621","00a398","ff4a26",GOLD,"ff8723",TEAL,"d755e5","bef630",GOLD][stage]
	var env=Environment.new()
	env.background_mode=Environment.BG_COLOR
	env.background_color=Color(sky)
	env.ambient_light_source=Environment.AMBIENT_SOURCE_COLOR
	env.ambient_light_color=Color("dfd6ff")
	env.ambient_light_energy=0.62
	eye.environment=env
	var sun=DirectionalLight3D.new()
	world.add_child(sun)
	sun.rotation_degrees=Vector3(-50,-32,0)
	sun.light_energy=0.95
	sun.shadow_enabled=true
	sun.directional_shadow_max_distance=44
	hero.floor_snap_length=0.22
	var hazard=stage in [3,8]
	var half=3 if hazard else width
	box(world,Vector3(0,-0.52,0),Vector3(half*2,1,32),INK,true)
	for z in range(-15,16,2):
		for x in range(-half+1,half,2):
			var tile=box(world,Vector3(x,-0.024,z),Vector3(2,0.048,2),floorcol)
			panels.surface(tile,floorcol,stage,posmod(x+z*2,5),false)
		if stage in [1,4,7,9]:
			for side in [-1,1]:
				box(world,Vector3(side*(half-1),0.01,z),Vector3(0.13,0.02,1.95),accent)
	for side in [-1,1]:
		if hazard:
			box(world,Vector3(side*6,-0.47,0),Vector3(6,0.9,32),INK,true)
			liquid(side*6,0,6,32,accent)
			box(world,Vector3(side*2.9,0.02,0),Vector3(0.2,0.04,32),GOLD)
		for j in range(8):
			var z=j*4-14
			var h=randf_range(5,9) if stage in [0,5,7,9] else 6.0
			if stage==4: h=0.42
			var x=side*(width+0.5)
			var wall=box(world,Vector3(x,h/2,z),Vector3(1,h,4),base,true)
			panels.surface(wall,base,stage,j%3,true)
			box(world,Vector3(x,h*0.52,z),Vector3(1.04,0.35,4),accent)
			box(world,Vector3(x,h,z),Vector3(1.15,0.18,4),"ffffff" if stage==5 else INK)
			if stage!=4:
				box(world,Vector3(x,h/2,z-1.9),Vector3(1.2,h,0.2),INK)
				box(world,Vector3(x,h*0.73,z),Vector3(1.12,0.7,2.4),INK)
				box(world,Vector3(x,h*0.73,z),Vector3(1.16,0.4,2),accent,false,false)
			if stage in [0,4,9]:
				box(world,Vector3(side*24,-5,z*2),Vector3(9,randf_range(11,26),7),"b64455")
			if stage==2: plant(side*(width-1),z)
		if stage==2: liquid(side*5,0,5,15,"15cacc")
		if stage==4:
			box(world,Vector3(side*6.4,2,0),Vector3(0.2,4,32),INK,true).visible=false
			for z in range(-14,15,4):
				box(world,Vector3(side*5.96,1,z),Vector3(0.09,2,0.14),GOLD)
			box(world,Vector3(side*5.96,1.85,0),Vector3(0.12,0.14,32),GOLD)
		box(world,Vector3(side*(width/2.0+1),3,-16.5),Vector3(width-2,6,1),base,true)
		box(world,Vector3(side*2.25,2.2,-15.88),Vector3(0.5,4.4,0.5),INK,true)
		for i in range(5): box(world,Vector3(side*2.25,i*0.8+0.4,-15.58),Vector3(0.38,0.37,0.15),GOLD)
	box(world,Vector3(0,3,16.5),Vector3(width*2,6,1),base,true)
	box(world,Vector3(0,5,-16),Vector3(5,2,1),INK,true)
	box(world,Vector3(0,2,-19),Vector3(4,4,6),TEAL,false,false)
	door=box(world,Vector3(0,2,-16),Vector3(4,4,0.45),"383554",true)
	box(door,Vector3(0,0,0.26),Vector3(3,0.2,0.1),PINK,false,false)
	var label=Label3D.new()
	world.add_child(label)
	label.position=Vector3(0,4.93,-15.4)
	label.text="%02d  /  ВЫХОД"%(stage+1)
	label.font_size=64
	label.pixel_size=0.009
	if stage in [1,3,6,8]:
		box(world,Vector3(0,6,0),Vector3(width*2,0.3,32),INK)
		for z in range(-14,16,4):
			box(world,Vector3(0,5.7,z),Vector3(width*2,0.4,0.35),base)
			box(world,Vector3(0,5.46,z),Vector3(3,0.1,0.6),accent if stage!=1 else TEAL,false,false)
	else:
		for i in range(0 if stage==5 else 32):
			box(world,Vector3(randf_range(-48,48),randf_range(10,19),-43),Vector3(randf_range(2,9),0.6,2),"ffefc2",false,false)
		if stage==4: box(world,Vector3(-21,12,-32),Vector3(9,9,1),"fff48a",false,false)
	phase=0
	detail()
	atmosphere()
	landmark()
	populate()
	msg(["ЛКМ • огонь    ПКМ • разряд","Shift • рывок в сторону","Найди золотую карту","Клавиша 2 • импульсный карабин","Укрывайся за ящиками","Ракеты взрываются при ударе","Подбор модуля автоматический","Сбей рывок ближнего робота","На островках есть щиты","Стреляй в ядро"][stage],2.2)

func plant(x,z):
	for i in range(5):
		var leaf=box(world,Vector3(x,1,z),Vector3(0.48,2.4,0.52),["2e9953","87cd39"][i%2])
		leaf.rotation=Vector3(randf_range(-0.6,0.6),i,randf_range(-0.7,0.7))

func liquid(x,z,w,d,col):
	box(world,Vector3(x,0.01,z),Vector3(w,0.04,d),col,false,false)
	for i in range(34):
		water.append(box(world,Vector3(x+randf_range(-w/2+0.6,w/2-0.6),0.05,z+randf_range(-d/2,d/2)),Vector3(randf_range(0.25,1.2),0.02,0.12),"ffe875" if stage==3 else "befdf0",false,false))

func populate():
	if stage==6:
		for i in range(3): pickup((i-1)*4,1,["power","speed","guard"][i])
		return
	if stage==9:
		spawn(0,-2.5,3)
		eye.look_at(Vector3(0,2.9,-0.4))
		pickup(-8,3,"med")
		pickup(8,3,"med")
		return
	if stage in [0,2,5,7]:
		for side in [-1,1]:
			var p=Vector3(side*(width-3),1,-side*3)
			var crate=box(world,p,Vector3(2,2,2),"196986",true)
			for i in [-1,1]:
				box(crate,Vector3(0,i*0.8,0),Vector3(2.05,0.2,2.05),GOLD)
				box(crate,Vector3(i*0.8,0,0),Vector3(0.18,2.04,2.06),INK)
	if stage==2: pickup(-6,-10,"key")
	pickup(1.7 if stage in [3,8] else -3,7,"med")
	if stage==5: tank(6.25,0.25)
	var waves=[[0,1,2],[2,0,0,1],[1,0,2,1],[1,1,1,0],[0,2,1,0,1],[0,2,2,1,0,1],[],[2,2,0,2,1,2],[1,0,2,1,0,2]]
	var line=waves[stage]
	for i in range(line.size()):
		spawn((-1 if i%2==0 else 1)*(1.55 if stage in [3,8] else 2.4+i%3*0.45),4-i*3.1,line[i])

func pickup(x,z,kind):
	var n=node(Vector3(x,1,z),world)
	items.append({"n":n,"kind":kind})
	box(world,Vector3(x,0.16,z),Vector3(1.15,0.32,1.15),INK)
	box(world,Vector3(x,0.33,z),Vector3(1,0.06,1),TEAL,false,false)
	if kind=="med":
		box(n,Vector3.ZERO,Vector3(0.95,0.7,0.45),"fff8e6")
		box(n,Vector3.ZERO,Vector3(0.19,0.55,0.49),"ff1244")
		box(n,Vector3.ZERO,Vector3(0.56,0.19,0.5),"ff1244")
	elif kind=="shield":
		box(n,Vector3.ZERO,Vector3(0.68,0.83,0.36),INK)
		box(n,Vector3.ZERO,Vector3(0.57,0.7,0.39),TEAL,false,false)
		box(n,Vector3(0,-0.41,0),Vector3(0.37,0.18,0.24),TEAL,false,false)
	elif kind=="key":
		box(n,Vector3.ZERO,Vector3(1.3,0.7,0.2),GOLD,false,false)
		box(n,Vector3(-0.3,0,0),Vector3(0.28,0.28,0.24),INK)
		box(n,Vector3(0,0,0),Vector3(0.68,0.09,0.26),INK)
		box(n,Vector3(0.27,-0.1,0),Vector3(0.1,0.22,0.24),INK)
	else:
		var id=["power","speed","guard"].find(kind)
		box(n,Vector3.ZERO,Vector3(1,1,1),[PINK,GOLD,TEAL][id],false,false)
		var l=Label3D.new()
		world.add_child(l)
		l.position=Vector3(x,2.65,z)
		l.billboard=BaseMaterial3D.BILLBOARD_ENABLED
		l.text=["УРОН +50%","ТЕМП +40%","ЩИТ +60"][id]
		l.font_size=50
		l.pixel_size=0.009

func spawn(x,z,t):
	var n=CharacterBody3D.new()
	world.add_child(n)
	var fly=t==1
	var boss=t==3
	n.position=Vector3(x,3.3 if fly else (3.7 if boss else 1.07),z)
	var c=CollisionShape3D.new()
	c.shape=BoxShape3D.new()
	c.shape.size=Vector3(7.4,7.3,4.2) if boss else (Vector3(1.6,0.95,1) if fly else Vector3(1.35,2.08,1.05))
	n.add_child(c)
	var model=node(Vector3.ZERO,n)
	if boss:
		model.scale=Vector3.ONE*3.5
		commander(model)
	var col=["fff2ce","ffc224","ff6126","f53536"][t]
	if stage==7 and t==2: col="fff3cc"
	if stage==8 and t==0: col="d2c4ac"
	var face=0.04 if fly else 0.48
	box(model,Vector3(0,face,0),Vector3(1.14,0.9,0.93),INK)
	box(model,Vector3(0,face+0.05,0),Vector3(1.06,0.85,0.96),col)
	box(model,Vector3(0,face,0.5),Vector3(0.97,0.46,0.09),INK)
	var eyes=[]
	var joints=[]
	for side in [-1,1]:
		var e=box(model,Vector3(0.23*side,face,0.56),Vector3(0.26,0.11,0.06),PINK,false,false)
		e.rotation.z=side*0.36
		eyes.append(e)
		if fly:
			var pivot=node(Vector3(0.5*side,0.16,0),model)
			joints.append(pivot)
			box(pivot,Vector3(0.37*side,0,0),Vector3(0.82,0.28,0.52),INK)
			box(pivot,Vector3(0.39*side,0.02,0.06),Vector3(0.71,0.17,0.49),"fff6d5")
			box(pivot,Vector3(0.64*side,0.01,0.14),Vector3(0.12,0.23,0.42),GOLD)
			pivot.rotation.z=side*0.55
			box(model,Vector3(0.47*side,-0.4,0),Vector3(0.23,0.4,0.34),TEAL,false,false)
		else:
			var leg=node(Vector3(0.29*side,-0.5,0),model)
			joints.append(leg)
			box(leg,Vector3(0,-0.24,0),Vector3(0.46,0.52,0.58),INK)
			box(leg,Vector3(0,-0.41,0.13),Vector3(0.49,0.25,0.65),col)
			box(leg,Vector3(0,-0.52,0.15),Vector3(0.5,0.08,0.66),INK)
			box(model,Vector3(0.69*side,-0.07,0),Vector3(0.41,0.6,0.7),GOLD)
			box(model,Vector3(0.72*side,-0.22,0.35),Vector3(0.42,0.39,0.54),INK)
			if t==2:
				var blade=node(Vector3(side*0.72,-0.2,0.48),model)
				blade.name="LeftBlade" if side<0 else "RightBlade"
				box(blade,Vector3(0,0,0.54),Vector3(0.11,0.18,1.08),PINK,false,false)
				box(blade,Vector3(0,0,0.6),Vector3(0.13,0.069,1),"fff8e4",false,false)
				box(blade,Vector3(0,0,0.13),Vector3(0.25,0.39,0.09),GOLD)
				var ear=box(model,Vector3(side*0.38,1.03,0),Vector3(0.18,0.74,0.24),col)
				ear.rotation.z=-side*0.38
				box(ear,Vector3(0,0.1,0.13),Vector3(0.09,0.42,0.035),PINK)
			if t==0 and stage!=6:
				if side>0:
					box(model,Vector3(0.71,-0.2,0.65),Vector3(0.45,0.43,0.58),INK)
					box(model,Vector3(0.71,-0.2,0.94),Vector3(0.34,0.32,0.08),GOLD)
					box(model,Vector3(0.71,-0.2,0.99),Vector3(0.22,0.22,0.07),PINK,false,false)
				if stage==8:
					box(model,Vector3(side*0.57,0.16,-0.27),Vector3(0.22,0.94,0.31),"8bc828")
	if not fly:
		box(model,Vector3(0,-0.26,0),Vector3(0.98,0.58,0.8),INK)
		box(model,Vector3(0,-0.23,0.42),Vector3(0.53,0.46,0.15),PINK if boss else GOLD,false,false)
		box(model,Vector3(0,-0.23,0.53),Vector3(0.31,0.28,0.1),"fffde2",false,false)
		box(model,Vector3(0,0.96,0),Vector3(0.23,0.18,0.71),GOLD)
	if t==2:
		box(model,Vector3(0,0.02,0.01),Vector3(1.09,0.16,1.04),"b31647")
		for i in range(4):
			box(model,Vector3(-0.49-i*0.09,0.16+i*0.09,-0.7-i*0.24),Vector3(0.28,0.16,0.35),PINK)
	if t==0 and stage==8:
		for i in range(3): box(model,Vector3(0.14*(i-1),0.11,0.55),Vector3(0.071,0.19,0.07),INK)
	enemies.append({"joints":joints,"n":n,"t":t,"hp":[55,42,68,2100][t],"wait":randf_range(0.9,2.3),"eyes":eyes,"model":model,"wind":false,"offset":randf()*6,"sidestep":0.0,"route":Vector3.ZERO,"lane":1 if x>0 else -1,"strike":Vector3.ZERO,"rush":0.0,"flash":0.0})

func msg(s,d=1.3):
	notice=s
	ttl=d

func mix_music():
	if not music.is_inside_tree(): return
	if duck and duck.is_valid(): duck.kill()
	var level=[-80,-13,-6][profile.music_level]
	if state in ["menu","dead","pause"]: level-=7
	duck=create_tween()
	duck.tween_property(music,"volume_db",float(level),0.38)

func mode(s):
	if s=="pause": save_options()
	state=s
	mix_music()
	Input.mouse_mode=Input.MOUSE_MODE_CAPTURED if s=="play" else Input.MOUSE_MODE_VISIBLE

func restart():
	hp=saved[0]
	armor=saved[1]
	score=saved[2]
	upgrade=saved[3]
	build()
	mode("play")

func save_options():
	profile.sensitivity=sens
	profile.silence=muted
	if profile.commit()!=OK: msg("Ошибка записи профиля",3)

func checkpoint():
	if practice: return
	profile.checkpoint=stage
	profile.stats=saved.duplicate()
	profile.active=true
	profile.difficulty=challenge
	save_options()

func _input(e):
	if e is InputEventKey and e.pressed and not e.echo:
		match e.physical_keycode:
			KEY_F2:
				if state in ["menu","pause","dead","win"]: training_screen()
			KEY_LEFT,KEY_RIGHT:
				if state=="training":
					training=posmod(training+(1 if e.physical_keycode==KEY_RIGHT else -1),10)
					stage=training
					build()
			KEY_1: switch_weapon(0)
			KEY_2: switch_weapon(1)
			KEY_N:
				if state=="menu" and profile.active: new_game=not new_game
			KEY_TAB:
				if state=="training" or (state=="menu" and (new_game or not profile.active)): challenge=(challenge+1)%3
			KEY_BRACKETLEFT,KEY_BRACKETRIGHT:
				profile.fov=clampi(profile.fov+(2 if e.physical_keycode==KEY_BRACKETRIGHT else -2),60,90)
				eye.fov=profile.fov
				save_options()
				msg("Обзор   %d°"%profile.fov)
			KEY_B:
				profile.music_level=(profile.music_level+1)%3
				mix_music()
				save_options()
				msg("Музыка   "+["выкл.","тихо","громко"][profile.music_level])
			KEY_M:
				muted=not muted
				save_options()
				AudioServer.set_bus_mute(0,muted)
				msg("Звук выключен" if muted else "Звук включён")
			KEY_F11:
				DisplayServer.window_set_mode(DisplayServer.WINDOW_MODE_WINDOWED if DisplayServer.window_get_mode()==DisplayServer.WINDOW_MODE_FULLSCREEN else DisplayServer.WINDOW_MODE_FULLSCREEN)
			KEY_ESCAPE:
				if state=="training": return_menu()
				elif state in ["menu","win"]: get_tree().quit()
				elif state=="play": mode("pause")
				elif state=="pause": mode("play")
			KEY_ENTER,KEY_KP_ENTER: confirm()
			KEY_R:
				if state in ["dead","pause"]: restart()
				elif state=="play" and ammo<capacity() and reload<=0: reload=reload_duration()
			KEY_Q:
				if state=="pause": get_tree().quit()
			KEY_MINUS,KEY_EQUAL:
				sens=clamp(sens+(0.00025 if e.physical_keycode==KEY_EQUAL else -0.00025),0.0005,0.007)
				save_options()
				msg("Мышь   %d%%"%round(sens*40000))
	if e is InputEventMouseButton and e.pressed and e.button_index in [MOUSE_BUTTON_WHEEL_UP,MOUSE_BUTTON_WHEEL_DOWN]:
		switch_weapon(1-gun)
	if e is InputEventMouseButton and e.pressed and state!="play" and e.button_index==1: confirm()
	if state=="play" and e is InputEventMouseMotion:
		hero.rotate_y(-e.screen_relative.x*sens)
		eye.rotation.x=clamp(eye.rotation.x-e.screen_relative.y*sens,-1.47,1.47)

func training_screen():
	if state in ["pause","dead"] and not practice:
		save_options()
		training=stage
	practice=true
	arena_reset()
	stage=training
	build()
	mode("training")

func arena_reset():
	saved=[100,40,0,0]
	hp=100
	armor=40
	upgrade=0
	score=0
	gun=0
	training_time=0.0
	training_fails=0

func return_menu():
	practice=false
	arena_reset()
	new_game=false
	stage=0
	challenge=profile.difficulty
	build()
	mode("menu")

func run_seconds():
	return training_time if practice else profile.elapsed

func confirm():
	if state=="play": return
	if state=="training":
		stage=training
		restart()
		return
	if state=="menu":
		if profile.active and not new_game:
			stage=profile.checkpoint
			saved=profile.stats.duplicate()
			challenge=profile.difficulty
		else:
			profile.elapsed=0
			profile.tries=0
		checkpoint()
	if state=="win":
		if practice: training_screen()
		else: return_menu()
		return
	if state=="pause": mode("play")
	else: restart()

func ray(a,b,exclude):
	var q=PhysicsRayQueryParameters3D.create(a,b)
	q.exclude=exclude
	return get_world_3d().direct_space_state.intersect_ray(q)

func burst(p,col,count):
	for i in range(count):
		var n=box(world,p,Vector3.ONE*0.1,col,false,false)
		n.scale=Vector3.ONE*randf_range(0.5,1.8)
		debris.append({"n":n,"v":Vector3(randf_range(-4,4),randf_range(-2,5),randf_range(-4,4)),"life":randf_range(0.13,0.38)})

func destruct(f):
	burst(f.n.position,PINK,20)
	sound(1,-8)
	f.n.collision_layer=0
	f.n.queue_free()
	enemies.erase(f)
	score+=1

func arc():
	charge=0
	cool=0.32
	arc_flash=0.14
	var start=eye.global_position
	var endpoint=start-eye.global_basis.z*55
	var first=ray(start,endpoint,[hero.get_rid()])
	last_target=first.position if first else endpoint
	lightning(start+eye.global_basis*Vector3(0,-0.28,-0.68),last_target)
	sound(1,-3,1.52)
	if not first: return
	var struck=[]
	for enemy in enemies:
		if enemy.n==first.collider: struck.append(enemy)
	if struck.is_empty():
		burst(last_target,TEAL,8)
		return
	for hop in range(2):
		var last=struck.back().n
		var candidate=null
		var distance=7.5
		for enemy in enemies:
			if struck.has(enemy): continue
			var d=enemy.n.position.distance_to(last.position)
			if d>=distance: continue
			var r=ray(last.position,enemy.n.position,[last.get_rid()])
			if r and r.collider==enemy.n:
				distance=d
				candidate=enemy
		if not candidate: break
		lightning(last.position,candidate.n.position)
		struck.append(candidate)
	for enemy in struck:
		hit=0.18
		interrupt(enemy)
		enemy.hp-=115 if enemy.t==3 else 61
		burst(enemy.n.position,TEAL,9)
		if enemy.hp<=0: destruct(enemy)

func lightning(a,b):
	var prev=a
	var count=clampi(roundi(a.distance_to(b)*2),2,35)
	for i in range(1,count+1):
		var next=a.lerp(b,float(i)/count)
		if i<count: next+=Vector3(randf_range(-0.09,0.09),randf_range(-0.09,0.09),0)
		var segment=box(world,(prev+next)*0.5,Vector3(0.055,0.055,prev.distance_to(next)+0.03),TEAL,false,false)
		if prev.distance_to(next)>0.001: segment.look_at(next,Vector3.RIGHT if abs((next-prev).normalized().y)>0.99 else Vector3.UP)
		debris.append({"n":segment,"v":Vector3.ZERO,"life":0.095})
		prev=next

func interrupt(f):
	if f.t!=2 or not (f.wind or f.rush>0): return
	f.wind=false
	f.wait=0.81
	f.rush=0
	for e in f.eyes: e.scale=Vector3.ONE
	burst(f.n.position,TEAL,5)
	msg("Рывок прерван",0.58)

func fire():
	if gun==1:
		carbine()
		return
	sound(0,-5,0.96+randf()*0.09)
	cool=0.28 if upgrade==2 else 0.4
	ammo-=1
	if ammo==0: reload=1.13
	var from=eye.global_position
	for i in range(7):
		var a=i*PI/3
		var r=0 if i==0 else randf_range(0.023,0.06)
		var dir=eye.global_basis*Vector3(cos(a)*r,sin(a)*r,-1)
		var res=ray(from,from+dir*70,[hero.get_rid()])
		if not res: continue
		burst(res.position,GOLD,2)
		for f in enemies:
			if res.collider!=f.n: continue
			hit=0.14
			var damage=19 if i==0 else 9
			if upgrade==1: damage=roundi(damage*1.5)
			if f.t==3 and res.position.distance_to(f.n.position+f.n.basis.z*2.1+Vector3(0,-0.8,0))<0.89:
				damage*=2
				plasma=0.18
				burst(res.position,TEAL,2)
			if i==0: interrupt(f)
			f.hp-=damage
			f.flash=0.11
			if f.hp<=0:
				destruct(f)
			break

func damage_player(amount):
	if hurt>0 or state!="play": return
	sound(1,-10,0.72)
	hurt=0.38
	amount=roundi(amount*[0.6,1.0,1.45][challenge])
	var take=min(amount,armor)
	armor-=take
	hp-=amount-take
	if hp<=0:
		hp=0
		if practice: training_fails+=1
		else: profile.tries+=1
		save_options()
		mode("dead")

func intercept(f,delta):
	var speed=[9,10,8,12,8][f.t]
	var travel=minf(0.78,delta.length()/speed)
	var lead=[0.1,0.53,0.88][challenge]
	var motion=hero.velocity.limit_length(6.0)
	motion.y*=0.22
	return (delta+motion*travel*lead).normalized()

func steer(f,flat,visible_target,dt):
	var n=f.n
	var forward=flat.normalized()
	var tangent=n.basis.x*f.lane
	var speed=[2.5,2.4,4.7][f.t]*[0.8,1.0,1.12][challenge]
	var dist=flat.length()
	f.sidestep-=dt
	if f.sidestep>0:
		return f.route*speed
	var v=forward
	if visible_target and f.t!=2:
		if dist<4.2: v=-forward
		elif dist<8: v=tangent*0.52
		elif dist>12: v=(forward+tangent*0.5).normalized()
	if f.t==2 and dist<1.6: return Vector3.ZERO
	if n.get_slide_collision_count()>0:
		var normal=n.get_slide_collision(0).get_normal()
		if normal.dot(v)<-0.2:
			var side=normal.cross(Vector3.UP).normalized()
			if abs(forward.dot(side))>0.22:
				side*=sign(forward.dot(side))
			else:
				side*=f.lane
			f.route=(side+normal*0.22).normalized()
			f.sidestep=0.54
			f.lane*=-1
			v=f.route
	return v*speed

func shoot(f,dir):
	var origin=f.n.position
	if f.t==3: origin+=f.n.basis*Vector3(2.74,-0.46,3.8)
	if f.t==4: origin+=f.n.basis*Vector3(0.92,0.88,0.82)
	if f.t==0: origin+=f.n.basis*Vector3(0.68,-0.17,0.96)
	if f.t in [0,3,4] and ray(f.n.position,origin,[f.n.get_rid()]):
		origin=f.n.position
	if f.t in [0,3,4]:
		var aim=(f.n.position+dir*f.n.position.distance_to(eye.global_position)-origin)
		if aim.length()>0.05: dir=aim.normalized()
	var n=node(origin,world)
	box(n,Vector3.ZERO,Vector3.ONE*0.39,PINK,false,false)
	box(n,Vector3.ZERO,Vector3(0.52,0.12,0.52),"fffcca",false,false)
	box(n,Vector3.ZERO,Vector3(0.12,0.52,0.12),"fffcca",false,false)
	if f.t==4:
		sound(0,-13,0.62)
		n.scale=Vector3.ONE*1.6
		box(n,Vector3.ZERO,Vector3(0.28,0.28,0.8),GOLD)
		if abs(dir.y)<0.999: n.look_at(n.position+dir)
	shots.append({"rocket":f.t==4,"n":n,"v":dir*([9,10,8,12,8][f.t]),"rid":f.n.get_rid(),"life":5.0})

func ai(dt):
	for f in enemies:
		var n=f.n
		var delta=eye.global_position-n.position
		var flat=Vector3(delta.x,0,delta.z)
		var d=flat.length()
		n.rotation.y=atan2(flat.x,flat.z)
		var res=ray(n.position,eye.global_position,[n.get_rid()])
		var visible_target=res and res.collider==hero
		if f.t==4 and f.wind and visible_target: cover_hint=0.2
		var melee=f.t==2
		if f.t==4:
			f.model.rotation.x=-0.07 if f.wind else 0.0
		elif f.t!=3:
			var v=steer(f,flat,visible_target,dt)
			if f.t==1:
				v.y=cos(time*2+f.offset)*0.82
			if f.wind: v*=0.18
			for i in range(2):
				var side=i*2-1
				if f.t==1:
					f.joints[i].rotation.z=side*(0.5+0.29*sin(time*23+f.offset))
				else:
					f.joints[i].rotation.x=side*minf(v.length()*0.13,0.5)*sin(time*10+f.offset)
				if melee:
					var blade=f.model.get_node("LeftBlade" if i==0 else "RightBlade")
					blade.rotation.x=-0.95 if f.wind else (0.03 if f.rush>0 else -0.24)
					blade.rotation.y=side*(0.8 if f.wind else -0.14)
			if f.rush>0:
				f.rush-=dt
				v=f.strike*11
				if d<1.8 and visible_target:
					damage_player(17)
					f.rush=0
					burst(n.position,PINK,5)
			n.velocity=v
			n.move_and_slide()
			if n.get_slide_collision_count()>0 and f.rush>0: f.rush=0
			n.position.x=clampf(n.position.x,-width+0.78,width-0.78)
			n.position.z=clampf(n.position.z,-14.9,14.9)
			if stage in [3,8]: n.position.x=clamp(n.position.x,-2.36,2.36)
			if f.t==1: n.position.y=clamp(n.position.y,2.7,4.0)
			if f.t!=1: f.model.position.y=abs(sin(time*7+f.offset))*0.075 if v.length()>0 else 0.0
		else:
			boss_clock+=dt
			f.model.get_node("Cannon").rotate_z(dt*(8.0 if f.wind else 0.6))
			if boss_clock>=3.0 and beam.is_empty():
				beam_x=hero.position.x
				for i in range(15): beam.append(box(world,Vector3(beam_x,0.06,i*2-14),Vector3(3.6,0.05,1.3),PINK,false,false))
				msg("УЙДИ С КРАСНОЙ ПОЛОСЫ",1)
			if boss_clock>4.1:
				if abs(hero.position.x-beam_x)<1.8: damage_player(30)
				for b in beam:
					burst(b.position,GOLD,5)
					b.queue_free()
				beam.clear()
				boss_clock=0
		if f.flash>0:
			f.flash-=dt
			f.model.scale=(Vector3.ONE*3.5 if f.t==3 else Vector3.ONE)*(1.05 if f.flash>0 else 1.0)
		f.wait-=dt
		if f.wait<=0:
			if f.wind:
				if visible_target:
					if melee:
						if d<2.3: damage_player(17)
						else: f.rush=0.31
					else:
						for j in (range(-2,3) if f.t==3 else [0]):
							shoot(f,intercept(f,delta).rotated(Vector3.UP,j*0.16))
				f.wind=false
				f.wait=0.6 if f.t==3 and f.hp<1050 else randf_range(1.05,1.85)
			elif visible_target and (not melee or d<4.8):
				f.strike=flat.normalized()
				f.wind=true
				f.wait=0.59 if melee else 0.48
				if melee: warning=0.5
			for e in f.eyes: e.scale=Vector3(1.3,2.6,1) if f.wind else Vector3.ONE
	for b in shots.duplicate():
		var p=b.n.position
		var end=p+b.v*dt
		var res=ray(p,end,[b.rid])
		b.life-=dt
		if res or b.life<0:
			if b.rocket:
				burst(p,GOLD,18)
				var impact=ray(p,eye.global_position,[])
				if impact and impact.collider==hero and p.distance_to(eye.global_position)<3.0: damage_player(24)
				elif res and res.collider==hero: damage_player(24)
			elif res and res.collider==hero: damage_player(12)
			burst(p,PINK,4)
			b.n.queue_free()
			shots.erase(b)
		else: b.n.position=end

func clock_label(seconds):
	var total=ceili(seconds)
	return "%02d:%02d"%[total/60,total%60]

func goal():
	if stage==6 and upgrade==0: return "Подойди к одному из модулей"
	if enemies.size()>0:
		if stage in [3,4,5,7,8]: return "Волна %d/2    Цели %02d"%[phase+1,enemies.size()]
		return "Цели   %02d"%enemies.size()
	if stage==2 and not key: return "Найди ключ"
	return "К выходу  •  %d м"%round(hero.position.distance_to(Vector3(0,0,-15)))

func interact():
	for item in items.duplicate():
		if not items.has(item): continue
		var n=item.n
		n.position.y=1.1+sin(time*2.7)*0.12
		n.rotation.y=sin(time)*0.5
		if hero.position.distance_to(n.position)>1.85: continue
		match item.kind:
			"med":
				if hp==100: continue
				var heal=mini(100-hp,40)
				hp+=heal
				msg("Аптечка   +%d"%heal)
				sound(2,-13)
			"shield":
				if armor>=100: continue
				armor=mini(100,armor+35)
				msg("Щит усилен")
				sound(2,-10)
			"key":
				key=true
				msg("Ключ получен")
			_:
				upgrade=1+["power","speed","guard"].find(item.kind)
				if upgrade==3: armor+=60
				for it in items: it.n.queue_free()
				items.clear()
				msg("Модуль установлен")
				break
		items.erase(item)
		n.queue_free()
	if enemies.is_empty() and stage in [3,4,5,7,8] and phase==0:
		next_wave()
	if enemies.is_empty() and not opened and (stage!=2 or key) and (stage!=6 or upgrade):
		sound(2,-9)
		opened=true
		door.position.y=8
		for b in beam: b.queue_free()
		beam.clear()
		msg("Сектор чист" if stage==9 else "Выход открыт")
		if stage==9 and practice:
			mode("win")
			return
		if stage==9:
			profile.active=false
			previous_record=profile.records[challenge]
			if previous_record==0 or ceili(profile.elapsed)<previous_record:
				profile.records[challenge]=ceili(profile.elapsed)
			save_options()
			mode("win")
	if opened and abs(hero.position.x)<1.9 and hero.position.z < -15 and stage<9:
		if practice:
			mode("win")
			return
		stage+=1
		saved=[min(100,hp+25),max(armor,20),score,upgrade]
		if stage==6: saved[0]=100
		checkpoint()
		restart()

func _physics_process(dt):
	hud.queue_redraw()
	if pilot: pilot.step()
	if state!="play" or test: return
	if practice: training_time+=dt
	else: profile.elapsed+=dt
	time+=dt
	weather(dt)
	ttl-=dt
	plasma-=dt
	warning-=dt
	cover_hint-=dt
	spawn_flash-=dt
	hurt-=dt
	hit-=dt
	dash-=dt
	cool-=dt
	if reload>0:
		reload-=dt
		if reload<=0:
			ammo=capacity()
			sound(2,-16,1.65)
	var v=Vector3(float(Input.is_physical_key_pressed(KEY_D))-float(Input.is_physical_key_pressed(KEY_A)),0,float(Input.is_physical_key_pressed(KEY_S))-float(Input.is_physical_key_pressed(KEY_W)))
	if pilot: v=pilot.pilot_dir
	if (pilot.pilot_dodge if pilot else Input.is_physical_key_pressed(KEY_SHIFT)) and dash<=0 and v.length()>0: dash=1.4
	var speed=13 if dash>1.23 else 5.9
	if stage==2 and abs(hero.position.x)>2.5 and abs(hero.position.x)<7.5 and abs(hero.position.z)<7.5 and hero.position.y<0.05: speed*=0.78
	var vel=hero.basis*v.normalized()*speed
	vel.y=hero.velocity.y-23*dt
	if hero.is_on_floor() and (pilot.pilot_jump if pilot else Input.is_physical_key_pressed(KEY_SPACE)): vel.y=7.1
	hero.velocity=vel
	hero.move_and_slide()
	sway=lerpf(sway,sin(time*11)*v.normalized().length(),0.18)
	if hazardous(hero.position):
		if last_hazard<=0: msg("Опасная поверхность • вернись на мост",1.3)
		last_hazard=0.45
		damage_player(9)
	last_hazard-=dt
	if state!="play": return
	charge=minf(1,charge+dt/3.6)
	arc_flash-=dt
	swap-=dt
	if (pilot.pilot_arc if pilot else Input.is_mouse_button_pressed(2)) and charge>=1 and cool<=0 and stage!=6:
		arc()
	if stage!=6 and (pilot.pilot_fire if pilot else Input.is_mouse_button_pressed(1)) and reload<=0 and cool<=0 and ammo>0: fire()
	ai(dt)
	if state!="play": return
	for bit in debris.duplicate():
		bit.v.y-=12*dt
		bit.n.position+=bit.v*dt
		bit.life-=dt
		if bit.life<0:
			debris.erase(bit)
			bit.n.queue_free()
	for i in range(water.size()): water[i].position.y=0.048+sin(time*3+i)*0.036
	interact()

func _notification(what):
	if what==NOTIFICATION_WM_CLOSE_REQUEST and state=="play": save_options()
	if what==NOTIFICATION_APPLICATION_FOCUS_OUT and state=="play" and not pilot: mode("pause")

func run_checks():
	for i in range(10):
		stage=i
		build()
		mode("play")
		await get_tree().physics_frame
		await get_tree().physics_frame
		for j in range(10):
			await get_tree().physics_frame
			ai(1.0/60)
		phase=1
		if enemies.size():
			await get_tree().physics_frame
			eye.look_at(enemies[0].n.position)
			fire()
			print("shots hit ",hit," stage ",stage)
			for f in enemies: f.n.queue_free()
			enemies.clear()
		interact()
		if i==2 or i==6:
			assert(not opened)
			for item in items.duplicate():
				if item.kind!="med":
					hero.position=item.n.position-Vector3.UP
					interact()
					break
		assert(opened)
		if i<9:
			hero.position=Vector3(0,0,-15.5)
			interact()
			assert(stage==i+1)
		else: assert(state=="win")
	mode("play")
	hurt=0
	damage_player(999)
	assert(state=="dead")
	restart()
	assert(hp>0)
	print("CHECKS COMPLETE")
	get_tree().quit()

func bot():
	for i in range(10):
		stage=i
		build()
		mode("play")
		hp=100
		armor=40
		await get_tree().physics_frame
		await get_tree().physics_frame
		var frames=0
		while enemies.size()>0 and frames<1800 and hp>0:
			frames+=1
			await get_tree().physics_frame
			hurt-=1.0/60
			cool-=1.0/60
			reload-=1.0/60
			if reload<=0 and ammo==0: ammo=8
			var target=enemies[0].n
			hero.look_at(Vector3(target.position.x,hero.position.y,target.position.z))
			eye.look_at(target.position)
			if cool<=0 and reload<=0: fire()
			if enemies.is_empty() and i in [3,4,5,7,8] and phase==0: next_wave()
			ai(1.0/60)
		print("Sector ",i+1," remaining ",enemies.size()," frames ",frames," hp ",hp)
		if enemies.size(): print(enemies[0].n.position, " player ",hero.position)
	get_tree().quit()

func sound(index,volume=-5,pitch=1.0):
	if test or pilot: return
	var audio=AudioStreamPlayer.new()
	world.add_child(audio)
	audio.stream=effects[index]
	audio.pitch_scale=pitch
	audio.volume_db=volume
	audio.finished.connect(audio.queue_free)
	audio.play()

func detail():
	match stage:
		0,9:
			for s in [-1,1]:
				for i in range(3):
					var x=s*(width-1.6)
					var z=i*10-10
					if stage==0:
						box(world,Vector3(x,1.4,z),Vector3(0.65,2.8,0.65),"559836",true)
						box(world,Vector3(x,1.3,z),Vector3(1.7,0.45,0.45),"64ab37")
						box(world,Vector3(x+s*0.68,1.7,z),Vector3(0.4,1.1,0.45),"64ab37")
						box(world,Vector3(x,2.88,z),Vector3(0.4,0.33,0.4),PINK)
					else:
						box(world,Vector3(x,4,z),Vector3(1.1,8,1.1),TEAL,true,false)
						for y in [1,7]:
							box(world,Vector3(x,y,z),Vector3(1.65,2,1.65),INK,true)
							box(world,Vector3(x,y,z),Vector3(1.73,0.4,1.73),GOLD)
			if stage==0:
				for s in [-1,1]:
					box(world,Vector3(s*5,3,-8),Vector3(1,6,1.5),"45456b",true)
				box(world,Vector3(0,6,-8),Vector3(11,1,1.5),INK)
				for i in range(9):
					box(world,Vector3(i-4,6,-7.2),Vector3(0.55,0.87,0.1),GOLD).rotation.z=-0.44
		1,7,8:
			for s in [-1,1]:
				for z in [-10,-2,6]:
					var x=s*(width-0.7)
					box(world,Vector3(x,3,z),Vector3(1.35,6,1.45),"483057" if stage==8 else "30345e",true)
					for y in [0.35,3.8,5.5]:
						box(world,Vector3(x,y,z),Vector3(1.49,0.32,1.54),GOLD if stage!=7 else "bc47c4")
					if stage==7:
						for j in range(4):
							box(world,Vector3(s*(width-1.5),4+j*0.66,z),Vector3(1,0.33,0.5),"fb6d54" if s==1 else "37c1ed",false,false)
						for j in range(7):
							box(world,Vector3(s*(width-2.6)+randf(),0.012,z+randf_range(-1,1)),Vector3(randf_range(0.2,0.9),0.012,0.1),"944689")
					if stage==8:
						box(world,Vector3(x-s,2,z),Vector3(0.55,0.86,0.55),"ff7121",false,false)
						box(world,Vector3(x-s,2.48,z),Vector3(0.35,0.72,0.35),"ffeb62",false,false)
		2:
			for i in range(-8,10,3):
				box(world,Vector3(i,7,0),Vector3(0.18,0.22,32),INK)
			for z in range(-14,16,5):
				box(world,Vector3(0,7,z),Vector3(20,0.3,0.2),INK)
			for s in [-1,1]:
				for i in range(9):
					box(world,Vector3(s*8.9,2.6,i*0.4-2),Vector3(0.4,5.2,0.42),["15cacc","65f5e5","34e1cb"][i%3],false,false)
				for j in range(4):
					box(world,Vector3(s*5,0.09,j*3-5),Vector3(1.05,0.08,0.8),"8fc633")
					box(world,Vector3(s*5,0.24,j*3-5),Vector3(0.3,0.28,0.3),"ff82b4")
		3:
			for s in [-1,1]:
				for z in [-9,1,10]:
					box(world,Vector3(s*7,3,z),Vector3(1.3,6,1.6),"ff8317",false,false)
					box(world,Vector3(s*7,5,z),Vector3(2.6,2,2.6),INK)
					box(world,Vector3(s*7,2,z),Vector3(1.36,4,0.65),"ffda27",false,false)
		4:
			for i in range(-14,16,4):
				for s in [-1,1]:
					box(world,Vector3(s*0.55,0.02,i),Vector3(1.45,0.04,0.29),GOLD).rotation.y=-s*0.52
		5:
			for i in range(55):
				box(world,Vector3(randf_range(-24,24),randf_range(7,19),-26),Vector3.ONE*0.14,"ffffff",false,false)
			for i in range(32):
				box(world,Vector3(i-16,12+sin(i*0.34),-24),Vector3(1,1.3+sin(i*0.63),0.2),"23d8a7",false,false)
		6:
			for side in [-1,1]:
				for i in range(4):
					box(world,Vector3(side*(2.5+i),2.6,-14),Vector3(0.4,randf_range(1,3),0.5),GOLD)
			spawn(0,-8,0)
			var friend=enemies.pop_back()
			friend.n.position=Vector3(-1.35,1.44,-7.95)
			friend.model.scale=Vector3.ONE*1.35
			box(friend.model,Vector3(0,0.01,0.37),Vector3(1.18,0.13,0.42),PINK)
			for side in [-1,1]:
				box(friend.model,Vector3(side*0.48,1.11,0),Vector3(0.06,0.44,0.06),INK)
				box(friend.model,Vector3(side*0.48,1.36,0),Vector3(0.19,0.19,0.19),GOLD)
			for e in friend.eyes:
				e.material_override=mats[TEAL+"false"]
				e.rotation.z*=-1
			box(world,Vector3(0,0.54,-6.8),Vector3(6,1.08,1.1),"35617a",true)
			box(world,Vector3(0,1.1,-6.8),Vector3(6.15,0.12,1.2),GOLD)

func next_wave():
	phase=1
	spawn_flash=1.1
	msg("Подкрепление  /  вторая волна",1.7)
	var z=-11 if hero.position.z>0 else 11
	for i in range(3):
		spawn((i-1)*1.95,z+(-2 if z<0 else 2)*(i%2),[2,1,0][i])

func traverse():
	for i in range(9):
		stage=i
		build()
		mode("play")
		for f in enemies: f.n.queue_free()
		enemies.clear()
		phase=1
		var points=[Vector3(0,0,-15.6)]
		if i==2: points=[Vector3(0,0,-10),Vector3(-6,0,-10),Vector3(0,0,-10),Vector3(0,0,-15.6)]
		if i==6: points=[Vector3(0,0,1),Vector3(4,0,1),Vector3(4,0,-10),Vector3(0,0,-10),Vector3(0,0,-15.6)]
		await get_tree().physics_frame
		await get_tree().physics_frame
		for point in points:
			for count in range(500):
				await get_tree().physics_frame
				var diff=point-hero.position
				diff.y=0
				if diff.length()<0.17: break
				hero.velocity=diff.normalized()*5.9+Vector3.DOWN
				hero.move_and_slide()
				interact()
				if stage!=i: break
		print("Walk ",i+1," -> ",stage+1," at ",hero.position)
		assert(stage==i+1)
	get_tree().quit()

func verify_features():
	test=true
	var path="user://verify_profile.tmp"
	profile.read_data(path)
	profile.fov=84
	challenge=2
	stage=8
	saved=[54,22,16,2]
	checkpoint()
	var check=preload("res://profile.gd").new()
	check.read_data(path)
	assert(check.active and check.checkpoint==8 and check.stats==saved and check.difficulty==2 and check.fov==84)
	DirAccess.remove_absolute(ProjectSettings.globalize_path(path))
	profile.enabled=false
	print("PROFILE OK")
	stage=0
	for blocked in [false,true]:
		build()
		for f in enemies: f.n.queue_free()
		enemies.clear()
		spawn(0,6,0)
		spawn(3,6,0)
		spawn(3,2,0)
		if blocked: box(world,Vector3(1.5,2,5),Vector3(0.5,4,8),INK,true)
		await get_tree().physics_frame
		await get_tree().physics_frame
		eye.look_at(enemies[0].n.position)
		arc()
		print("ARC remaining ",enemies.size()," wall ",blocked)
		assert(enemies.size()==(2 if blocked else 0))
	print("FEATURES OK")
	get_tree().quit()

func commander(model):
	for side in [-1,1]:
		var shoulder=node(Vector3(side*0.78,0.32,0),model)
		shoulder.rotation.z=side*-0.23
		box(shoulder,Vector3.ZERO,Vector3(0.52,0.6,0.89),INK)
		box(shoulder,Vector3(0,0.05,0.01),Vector3(0.48,0.57,0.93),"e33835")
		for i in range(4):
			box(shoulder,Vector3(-0.18+i*0.12,0.17,0.49),Vector3(0.117,0.12,0.03),GOLD if i%2 else INK)
		box(model,Vector3(side*0.31,-0.87,0.29),Vector3(0.5,0.34,0.48),INK)
		box(model,Vector3(side*0.31,-0.78,0.34),Vector3(0.44,0.26,0.48),"e45326")
		for i in range(3): box(model,Vector3(side*(0.16+i*0.15),-0.94,0.56),Vector3(0.124,0.18,0.13),"6a5161")
	for i in [-1,0,1]:
		var pipe=box(model,Vector3(i*0.27,1.02,-0.17),Vector3(0.2,0.58,0.2),GOLD)
		pipe.rotation.z=-i*0.35
		box(pipe,Vector3(0,0.24,0),Vector3(0.24,0.11,0.24),INK)
	var cannon=node(Vector3(0.79,-0.13,0.6),model)
	cannon.name="Cannon"
	box(cannon,Vector3.ZERO,Vector3(0.64,0.64,0.63),INK)
	for i in range(6):
		var a=TAU*i/6.0
		var p=Vector3(sin(a)*0.205,cos(a)*0.205,0.33)
		box(cannon,p,Vector3(0.17,0.17,0.26),GOLD)
		box(cannon,p+Vector3(0,0,0.14),Vector3(0.105,0.105,0.05),INK)
	box(model,Vector3(-0.78,-0.35,0.54),Vector3(0.67,0.5,0.49),INK)
	for i in range(4):
		box(model,Vector3(-1+i*0.15,-0.38,0.68),Vector3(0.132,0.49,0.31),"755274")
	box(model,Vector3(0,0.13,0.54),Vector3(0.58,0.22,0.15),INK)
	for i in range(5): box(model,Vector3(-0.22+i*0.11,0.12,0.63),Vector3(0.07,0.14,0.05),"e4cbb3")

var jets=[]
var jet_time=0.0
var jet_index=0
var scenery=[]
var ripple=[]
var clock=0.0

func atmosphere():
	jet_index=0
	jet_time=0.0
	clock=0
	jets.clear()
	scenery.clear()
	ripple.clear()
	match stage:
		0:
			for side in [-1,1]:
				for i in range(9):
					var x=side*randf_range(12,17)
					var h=randf_range(7,15)
					for j in range(5):
						box(world,Vector3(x,h-2*j,i*4-18),Vector3(3.2+0.38*j,2.1,3.8),["fc8c48","f86a41","da4639","bd4835","933353"][j])
		1:
			for z in [-9,5]:
				var side=sign(z)
				box(world,Vector3(side*3.35,1.15,z),Vector3(3.3,2.3,0.68),"39497c",true)
				box(world,Vector3(side*3.35,2.28,z),Vector3(3.36,0.14,0.74),TEAL,false,false)
		2:
			for i in range(24):
				var side=1 if i%2 else -1
				var x=side*randf_range(2,9)
				var z=randf_range(-15,15)
				var length=randf_range(0.7,2.7)
				box(world,Vector3(x,7-length/2,z),Vector3(0.12,length,0.14),"267552")
				for k in range(3):
					box(world,Vector3(x+(0.13 if k%2 else -0.13),7-length+k*0.36,z),Vector3(0.36,0.45,0.32),["4baf56","8adb4a"][k%2]).rotation.z=0.53 if k%2 else -0.53
		3:
			for z in [6,-5,0]:
				var group=node(Vector3(0,0,z),world)
				for k in range(-4,5):
					box(group,Vector3(k*0.64,0.52,0),Vector3(0.42,1,1.28),"ff4625",false,false)
					box(group,Vector3(k*0.64,0.35,0),Vector3(0.26,0.69,1.36),"ffeb56",false,false)
				group.visible=false
				jets.append(group)
				for side in [-1,1]:
					box(world,Vector3(0,0.017,z+side*0.74),Vector3(5.72,0.026,0.075),GOLD)
		4:
			for i in range(10):
				for side in [-1,1]:
					var post=node(Vector3(side*8,-3,i*9-45),world)
					box(post,Vector3.ZERO,Vector3(0.4,11,0.5),"573158")
					box(post,Vector3(0,5.4,0),Vector3(1.33,0.25,0.66),GOLD)
					box(post,Vector3(0,5.7,0),Vector3(0.26,0.38,0.28),"fffac7",false,false)
					scenery.append(post)
			for z in [-9,0,9]:
				box(world,Vector3(0,0.014,z),Vector3(12,0.02,0.36),INK)
				for side in [-1,1]:
					box(world,Vector3(0,0.026,z+side*0.22),Vector3(12,0.017,0.14),GOLD)
			for side in [-1,1]:
				box(world,Vector3(side*3.55,0.72,side*4.5),Vector3(2.2,1.44,2),"18597a",true)
				box(world,Vector3(side*3.55,1.41,side*4.5),Vector3(2.3,0.11,2.08),GOLD)
		5,7:
			for i in range(90):
				var snow=stage==5
				var p=Vector3(randf_range(-width,width),randf_range(0,8),randf_range(-16,16))
				ripple.append(box(world,p,Vector3(0.045,0.055 if snow else 0.41,0.045),"dcf4ff" if snow else "606ecb"))
		6:
			for j in range(3):
				var x=(j-1)*4
				var c=[PINK,GOLD,TEAL][j]
				box(world,Vector3(x,0.01,4),Vector3(0.12,0.02,3.3),c,false,false)
			for side in [-1,1]:
				for j in range(4):
					box(world,Vector3(side*6,0.8,-j*3.4),Vector3(1.7,1.6,2.3),"865341",true)
					box(world,Vector3(side*6,1.62,-j*3.4),Vector3(1.8,0.14,2.4),GOLD)
		8:
			for z in [-8,6]:
				var x=4.4 if z<0 else -4.4
				box(world,Vector3(x,-0.04,z),Vector3(3.1,0.12,4),"795874")
				box(world,Vector3(x,0.04,z),Vector3(2.98,0.055,3.9),"966b96")
				pickup(x,z,"shield")
		9:
			for j in range(48):
				var a=j*TAU/48
				box(world,Vector3(sin(a)*9,0.017,cos(a)*9-2.5),Vector3(1.16,0.025,0.29),GOLD).rotation.y=a
			for i in range(6):
				box(world,Vector3((i-2.5)*3.1,0.018,8.5),Vector3(1.75,0.02,0.38),INK)

func weather(dt):
	if is_instance_valid(rotor): rotor.rotate_z(dt*0.72)
	for stripe in cascade: stripe.position.y=wrapf(stripe.position.y-dt*3,0.32,2.52)
	clock+=dt
	for obj in scenery:
		obj.position.z=wrapf(obj.position.z+dt*17,-45,45)
	for r in ripple:
		r.position.y=wrapf(r.position.y-dt*(2.5 if stage==5 else 13),0,8)
	if stage==3 and not jets.is_empty():
		var jet=jets[jet_index]
		if opened:
			jet.visible=false
			return
		jet_time+=dt
		jet.visible=jet_time>=1.8
		jet.scale.y=0.035 if jet_time<3.05 else 0.62+0.12*sin(clock*39)
		if jet_time>=3.05 and abs(hero.position.z-jet.position.z)<0.7 and abs(hero.position.x)<3 and hero.position.y<0.58:
			damage_player(14)
		if jet_time>=3.44:
			jet.visible=false
			jet_index=(jet_index+1)%3
			jet_time=0

func tank(x,z):
	spawn(x,z,0)
	var f=enemies.back()
	f.t=4
	f.hp=240
	f.n.position.y=1.12
	f.n.get_child(0).shape.size=Vector3(3,2.18,2.25)
	for child in f.model.get_children(): child.queue_free()
	f.eyes.clear()
	box(f.model,Vector3(0,-0.23,0),Vector3(2.45,0.99,2.02),"214ab3")
	for side in [-1,1]:
		box(f.model,Vector3(side*1.15,-0.63,0),Vector3(0.76,0.88,2.3),INK)
		for j in range(5):
			box(f.model,Vector3(side*1.15,-0.93+j*0.15,1.17),Vector3(0.67,0.086,0.08),"66537b")
		box(f.model,Vector3(side*0.58,0.08,1.03),Vector3(0.48,0.19,0.052),"ffeed4").rotation.z=side*0.39
	box(f.model,Vector3(0,0.59,0),Vector3(1.6,0.73,1.25),"2779c9")
	box(f.model,Vector3(0,0.58,0.65),Vector3(1.27,0.53,0.12),INK)
	f.eyes.append(box(f.model,Vector3(0,0.58,0.73),Vector3(0.92,0.14,0.1),PINK,false,false))
	box(f.model,Vector3(0.92,0.88,0),Vector3(0.94,0.94,1.22),INK)
	for j in range(4):
		var p=Vector3(0.7+0.44*(j%2),0.66+0.44*floori(j/2.0),0.64)
		box(f.model,p,Vector3(0.38,0.38,0.08),GOLD)
		box(f.model,p+Vector3(0,0,0.06),Vector3(0.24,0.24,0.08),INK)

func hazardous(p:Vector3):
	if stage not in [3,8] or abs(p.x)<=3.06 or p.y>=0.08: return false
	if stage==8:
		if abs(p.z+8)<2 and abs(p.x-4.4)<1.55: return false
		if abs(p.z-6)<2 and abs(p.x+4.4)<1.55: return false
	return true

func audit():
	test=true
	stage=1
	challenge=1
	mode("play")
	for block in [false,true]:
		build()
		for f in enemies: f.n.queue_free()
		enemies.clear()
		tank(0,3)
		var turret=enemies[0]
		turret.wait=30.0
		hero.position=Vector3(0,0,9)
		hp=100
		armor=0
		if block: box(world,Vector3(0,1.8,7.3),Vector3(3.2,3.6,0.3),INK,true)
		await get_tree().physics_frame
		await get_tree().physics_frame
		shoot(turret,(eye.global_position-turret.n.position).normalized())
		for j in range(90): ai(1.0/60)
		print("ROCKET cover ",block," hp ",hp)
		assert(hp==(100 if block else 76))
	for dist in [3.1,6.0,12.0,18.0]:
		stage=9
		build()
		hero.position=Vector3(0,0,dist-2.5)
		var core=enemies[0]
		await get_tree().physics_frame
		await get_tree().physics_frame
		eye.look_at(core.n.position+Vector3(0,-0.8,2.1))
		fire()
		print("CORE distance ",dist," weak ",plasma>0," damage ",2100-core.hp)
		assert(plasma>0 and core.hp<2100)
	stage=8
	assert(hazardous(Vector3(4,0,0)))
	assert(not hazardous(Vector3(-4,0,6)))
	assert(not hazardous(Vector3(4,0,-8)))
	stage=3
	build()
	hp=100
	armor=0
	hero.position=Vector3(0,0,6)
	for i in range(204):
		hurt-=1.0/60
		weather(1.0/60)
	assert(hp==86)
	hero.position.y=0.9
	jet_time=3.1
	hurt=0
	weather(1.0/60)
	assert(hp==86)
	print("AUDIT OK")
	get_tree().quit()


func switch_weapon(slot):
	if state!="play" or stage==6 or slot==gun: return
	if stage<3:
		msg("Карабин откроется в литейной")
		return
	clips[gun]=ammo
	gun=slot
	ammo=clips[gun]
	reload=reload_duration() if ammo==0 else 0.0
	cool=maxf(cool,0.22)
	swap=0.24
	msg("Импульсный карабин" if gun==1 else "Дробовик",0.85)

func capacity():
	return 8 if gun==0 else 24

func reload_duration():
	return 1.13 if gun==0 else 1.45

func carbine():
	cool=0.092 if upgrade==2 else 0.13
	ammo-=1
	if ammo==0: reload=reload_duration()
	sound(0,-12,1.88)
	var origin=eye.global_position
	var endpoint=origin-eye.global_basis.z*62
	var res=ray(origin,endpoint,[hero.get_rid()])
	var target=res.position if res else endpoint
	var muzzle=origin+eye.global_basis*Vector3(0,-0.27,-0.72)
	var dir=target-muzzle
	if dir.length()>0.05:
		var tracer=box(world,muzzle+dir*0.5,Vector3(0.018,0.018,dir.length()),"fff198",false,false)
		tracer.look_at(target,Vector3.RIGHT if abs(dir.normalized().y)>0.98 else Vector3.UP)
		debris.append({"n":tracer,"v":Vector3.ZERO,"life":0.042})
	if not res: return
	burst(target,TEAL,3)
	for f in enemies:
		if res.collider!=f.n: continue
		var amount=25 if upgrade==1 else 17
		if f.t==3 and target.distance_to(f.n.position+f.n.basis.z*2.1+Vector3(0,-0.8,0))<0.89:
			amount*=3
			plasma=0.12
		elif f.t in [0,2] and target.y>f.n.position.y+0.32:
			amount*=2
			interrupt(f)
			plasma=0.12
		f.hp-=amount
		hit=0.09
		f.flash=0.07
		if f.hp<=0: destruct(f)
		break

func weapons_check():
	test=true
	stage=3
	mode("play")
	build()
	await get_tree().physics_frame
	await get_tree().physics_frame
	eye.look_at(enemies[0].n.position)
	var initial=enemies[0].hp
	switch_weapon(1)
	fire()
	assert(ammo==23 and enemies[0].hp==initial-17)
	switch_weapon(0)
	assert(ammo==8)
	switch_weapon(1)
	assert(ammo==23 and gun==1)
	ammo=0
	switch_weapon(0)
	switch_weapon(1)
	assert(ammo==0 and reload>0)
	print("WEAPONS OK")
	get_tree().quit()

func training_check():
	test=true
	profile.active=true
	profile.stats=[75,20,7,0]
	profile.elapsed=20
	profile.checkpoint=2
	training=9
	training_screen()
	confirm()
	assert(stage==9 and practice and state=="play")
	hurt=0
	damage_player(900)
	assert(state=="dead" and training_fails==1)
	confirm()
	for f in enemies: f.n.queue_free()
	enemies.clear()
	interact()
	assert(profile.active and profile.tries==0 and state=="win")
	confirm()
	assert(state=="training")
	return_menu()
	confirm()
	assert(stage==2 and hp==75 and profile.elapsed==20 and not practice)
	print("TRAINING ISOLATION OK")
	get_tree().quit()
var rotor
var cascade=[]
func landmark():
	rotor=null
	cascade.clear()
	match stage:
		0:
			box(world,Vector3(3.9,6.6,-21),Vector3(0.52,13.2,0.52),"e2e4de")
			rotor=node(Vector3(3.9,12.9,-20.3),world)
			box(rotor,Vector3.ZERO,Vector3(0.95,0.95,1.08),"e4ebe4")
			box(rotor,Vector3(0,0,0.63),Vector3(0.59,0.59,0.32),GOLD)
			for i in range(3):
				var arm=node(Vector3.ZERO,rotor)
				arm.rotation.z=TAU*i/3
				box(arm,Vector3(0,1.23,0),Vector3(0.25,2.3,0.4),"b5becf")
				box(arm,Vector3(0.12,2.78,0),Vector3(0.59,2.67,0.43),"fff8e4")
				box(arm,Vector3(0.12,4.14,0),Vector3(0.5,0.36,0.42),GOLD)
			for side in [-1,1]:
				for i in range(5):
					var x=side*randf_range(7.5,9.3)
					box(world,Vector3(x,0.22,randf_range(5.5,11)),Vector3(0.15,0.45,0.19),"86b03c").rotation.z=side*0.4
		2:
			for side in [-1,1]:
				for i in range(9):
					var x=side*randf_range(3.1,7.1)
					var z=randf_range(-6,6)
					for j in range(3):
						box(world,Vector3(x,0.064,z),Vector3(0.7,0.035,0.31),"6c9d29").rotation.y=j*PI/3
					var petal=box(world,Vector3(x,0.2,z),Vector3(0.26,0.23,0.29),"fc4995")
					petal.rotation.z=randf_range(-0.4,0.4)
					box(world,Vector3(x,0.31,z),Vector3(0.11,0.15,0.13),GOLD)
		5:
			var dish=node(Vector3(-4.3,8.35,-17),world)
			dish.rotation.z=-0.46
			box(world,Vector3(-4.3,6.59,-17),Vector3(0.65,3.8,0.64),INK)
			for i in range(-5,6):
				box(dish,Vector3(i*0.49,i*i*0.051,0),Vector3(0.51,0.57,3.1-abs(i)*0.45),"f2f1e2")
			box(dish,Vector3(0,1.42,0),Vector3(0.16,2.8,0.16),INK)
			box(dish,Vector3(0,2.83,0),Vector3(0.43,0.44,0.46),GOLD,false,false)
		6:
			var signboard=box(world,Vector3(0,4.56,-8),Vector3(4.5,2.36,0.35),INK)
			for i in [-1,1]:
				var wrench=node(Vector3(0,0,0.25),signboard)
				wrench.rotation.z=i*0.84
				box(wrench,Vector3.ZERO,Vector3(0.18,2,0.07),TEAL,false,false)
				box(wrench,Vector3(0,0.82,0),Vector3(0.62,0.15,0.09),TEAL,false,false)
				for s in [-1,1]:
					box(wrench,Vector3(0.25*s,1.03,0),Vector3(0.14,0.49,0.08),TEAL,false,false)
		7:
			for side in [-1,1]:
				for z in [-6,3,11]:
					for i in range(3):
						var p=Vector3(side*5.2,2.52,z+0.63*i)
						box(world,p,Vector3(0.45,0.68,0.46),"ff3868",false,false)
						box(world,p,Vector3(0.47,0.18,0.47),"ffbf59",false,false)
						box(world,p+Vector3.UP*0.44,Vector3(0.29,0.24,0.29),INK)
		8:
			for side in [-1,1]:
				var head=node(Vector3(side*5.55,3.92,-15.08),world)
				box(head,Vector3.ZERO,Vector3(3.8,2.14,0.87),INK)
				box(head,Vector3.ZERO,Vector3(3.58,2.13,0.95),"cda8ad")
				box(head,Vector3(0,1.1,0),Vector3(2.84,0.41,0.79),"cda8ad")
				box(head,Vector3(0,-0.65,0.55),Vector3(0.44,0.46,0.23),INK)
				for j in [-1,1]:
					box(head,Vector3(j*0.91,0.1,0.49),Vector3(1.11,0.68,0.25),INK).rotation.z=j*0.19
					box(head,Vector3(j*0.91,0.05,0.64),Vector3(0.43,0.21,0.14),"ff9522",false,false)
				for j in range(5):
					box(head,Vector3(j*0.46-0.92,-1.23,0.22),Vector3(0.35,0.49,0.58),"cda8ad")
					box(head,Vector3(j*0.46-0.92,-2.46,-0.2),Vector3(0.47,2.93,0.38),"98da11",false,false)
					cascade.append(box(world,Vector3(side*5.55+j*0.46-0.92,0.4+j*0.44,-15),Vector3(0.2,0.65,0.18),"e7ff58",false,false))
