extends RefCounted

var route=[]
var visit=-1
var local_frames=0
var pilot_dir=Vector3.ZERO
var pilot_fire=false
var pilot_arc=false
var pilot_jump=false
var pilot_dodge=false
var run_id=0
var fails=0
var pilot_rng=RandomNumberGenerator.new()
var session
var g:
	get: return session.get_ref()
var attempts=0
var count=1

func start(game):
	session=weakref(game)
	pilot_rng.seed=2027
	for arg in OS.get_cmdline_user_args():
		if arg.begins_with("--runs="): count=clampi(int(arg.get_slice("=",1)),1,100)
	g.challenge=0
	g.confirm()

func step():
	if attempts>6:
		push_error("Campaign check stalled")
		g.get_tree().quit(1)
		return
	if g.state=="win":
		print("WIN ",g.profile.elapsed," ",run_id," ",g.challenge," ",g.score," ",g.hp," ",fails)
		fails=0
		run_id+=1
		if run_id>=count:
			print("CAMPAIGN OK")
			g.get_tree().quit()
			return
		attempts=0
		g.confirm()
		g.challenge=run_id%3
		g.confirm()
	if g.state=="dead" or local_frames>2550:
		print("RETRY ",run_id," ",g.stage," ",g.state," ",g.hero.position," ",g.enemies.size()," ",g.goal())
		fails+=1
		attempts+=1
		g.restart()
		visit=-1
	if visit!=g.stage:
		visit=g.stage
		if g.stage>=3 and g.stage!=6: g.switch_weapon(1)
		local_frames=0
		route=[]
		if g.stage==2: route=[Vector3(0,0,-10),Vector3(-6,0,-10),Vector3(0,0,-10)]
		if g.stage==6:
			var choice=(run_id/3)%3
			route=[Vector3((choice-1)*4,0,6),Vector3((choice-1)*4,0,1),Vector3(4,0,1),Vector3(4,0,-10),Vector3(0,0,-10)]
		route.append(Vector3(0,0,-15.58))
		print("BEGIN ",run_id," ",visit," ",g.hp," ",g.armor," ",g.upgrade," ",g.score)
	local_frames+=1
	pilot_jump=false
	pilot_dodge=false
	pilot_dir=Vector3.ZERO
	pilot_fire=false
	pilot_arc=false
	if local_frames<5: return
	if local_frames%311==0 and run_id%2==1 and g.stage>=3: g.switch_weapon(1-g.gun)
	if g.enemies.is_empty():
		if route.is_empty(): return
		var point=route.front()
		var dir=point-g.hero.position
		dir.y=0
		if dir.length()<0.22:
			route.pop_front()
			return
		g.hero.look_at(g.hero.position+dir)
		g.eye.rotation.x=0
		pilot_dir=Vector3.FORWARD
		if local_frames%90==0: pilot_jump=true
		return
	var best=null
	var nearest=INF
	for f in g.enemies:
		var col=g.ray(g.eye.global_position,f.n.position,[g.hero.get_rid()])
		var d=g.hero.position.distance_to(f.n.position)
		if col and col.collider==f.n and d<nearest:
			best=f
			nearest=d
	if best==null:
		pilot_dir=g.hero.basis.inverse()*Vector3(-sign(g.hero.position.x),0,-0.5).normalized()
		pilot_jump=local_frames%42==0
		return
	var aim=best.n.position
	if g.stage==9: aim+=best.n.basis.z*1.95+Vector3.DOWN*0.78
	g.hero.look_at(Vector3(aim.x,g.hero.position.y,aim.z))
	g.eye.look_at(aim)
	g.hero.rotate_y(pilot_rng.randfn(0,0.024))
	pilot_fire=local_frames%6==0
	pilot_arc=local_frames%13==0
	var motion=Vector3.ZERO
	if g.stage==9:
		motion.x=sign(cos(local_frames*0.042))
		if g.beam.size() and abs(g.hero.position.x-g.beam_x)<2.7:
			motion.x=1 if g.beam_x<0 else -1
			pilot_dodge=true
	elif g.stage!=6:
		motion.x=sign(cos(local_frames*0.063))*0.5
		if abs(g.hero.position.x)>1.85: motion.x=-sign(g.hero.position.x)
	pilot_dir=g.hero.basis.inverse()*motion
