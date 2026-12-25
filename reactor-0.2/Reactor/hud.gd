extends CanvasLayer
var g
var canvas=Control.new()
const ink="150e2c"
const paper="fff5df"
const gold="ffc02a"
const teal="2ef3dc"
const red="ff345d"

func _ready():
	add_child(canvas)
	canvas.draw.connect(paint)
func queue_redraw(): canvas.queue_redraw()
func rect(x,y,w,h,c):
	canvas.draw_rect(Rect2(round(x),round(y),round(w),round(h)),Color(c))
func txt(s,x,y,size,c=paper,center=false):
	var font=ThemeDB.fallback_font
	if center: x-=font.get_string_size(s,HORIZONTAL_ALIGNMENT_LEFT,-1,size).x/2
	canvas.draw_string(font,Vector2(round(x),y),s,HORIZONTAL_ALIGNMENT_LEFT,-1,size,Color(c))
func panel(x,y,w,h):
	rect(x+4,y,w-8,h,ink)
	rect(x,y+4,w,h-8,ink)
	rect(x+5,y+2,w-10,1,"613e81")
func paint():
	var back=maxf(0.0,g.cool-0.21)*52 if g.gun==0 else maxf(0,g.cool-0.05)*82
	var slide=sin(clamp(g.reload/g.reload_duration(),0,1)*PI)*65+maxf(0,g.swap)*250
	canvas.draw_set_transform(Vector2(round(320+g.sway*3),round(360+abs(g.sway)*2+slide-back)),0,Vector2.ONE)
	if back>6 and g.arc_flash<=0:
		for i in range(12):
			canvas.draw_set_transform(Vector2(320,270),i*PI/6,Vector2.ONE)
			rect(-3,-34,6,26,gold)
			rect(-6,-20,12,22,paper)
		canvas.draw_set_transform(Vector2(320,350),0,Vector2.ONE)
	if g.stage!=6:
		if g.gun==1: rifle()
		else: weapon()
	canvas.draw_set_transform(Vector2.ZERO,0,Vector2.ONE)
	if g.hurt>0:
		for i in [0,1]:
			rect(0,i*354,640,6,red)
			rect(i*634,0,6,360,red)
	for j in [-1,1]:
		rect(319+j*6,178,4,5,ink)
		rect(318,179+j*6,5,4,ink)
		rect(320+j*6,179,2,3,paper)
		rect(319,180+j*6,3,2,paper)
		if g.hit>0:
			for k in [-1,1]: rect(319+j*10,179+k*10,3,3,gold if g.plasma>0 else red)
	if g.state=="play":
		panel(12,306,105,42)
		if g.stage>=3 and g.stage!=6:
			panel(527,253,101,24)
			txt("1  ДРОБЬ" if g.gun==0 else "2  КАРАБИН",577,269,11,paper,true)
		panel(527,279,101,25)
		txt("ПКМ",536,296,11,teal)
		rect(568,289,50,5,"503565")
		rect(568,289,50*g.charge,5,teal)
		if g.arc_flash>0:
			for side in [-1,1]:
				rect(319+side*14,177,2,7,teal)
		if g.upgrade>0:
			panel(12,279,105,25)
			txt(["","УРОН +50%","ТЕМП +40%","ЩИТ +60"][g.upgrade],21,296,12,gold)
		txt("+",19,332,24,red)
		txt(str(g.hp),40,331,21)
		txt(str(g.armor),84,330,12,teal)
		rect(20,337,88,4,"4c395a")
		rect(20,337,0.88*g.hp,4,red)
		panel(527,306,101,42)
		txt("%02d / %02d"%[g.ammo,g.capacity()],540,332,19,gold)
		rect(538,337,78*(1-max(g.dash,0)/1.4),3,teal)
		panel(12,12,186,27)
		txt("%02d   "%(g.stage+1)+g.NAMES[g.stage],21,30,12)
		var goal=g.goal()
		panel(614-goal.length()*8,12,goal.length()*8+14,27)
		txt(goal,621-goal.length()*8,30,12,teal)
		if g.stage==9 and g.enemies.size():
			rect(214,20,212,10,ink)
			rect(216,22,208*g.enemies[0].hp/2100,6,red)
			txt("РЕАКТОР  /  II" if g.enemies[0].hp<1050 else "РЕАКТОР  /  I",320,43,11,paper,true)
		for f in g.enemies:
			var dir=g.hero.to_local(f.n.position)
			var angle=atan2(dir.x,-dir.z)
			if abs(angle)>atan(tan(deg_to_rad(g.eye.fov*0.5))*16.0/9.0):
				var p=Vector2(320,180)+Vector2(sin(angle)*225,-cos(angle)*92)
				rect(p.x-4,p.y-4,9,9,ink)
				rect(p.x-2,p.y-2,5,5,red)
		if g.opened or (g.stage==2 and g.enemies.is_empty() and not g.key):
			var dest=Vector3(0,0,-15.8) if g.opened else Vector3(-6,0,-10)
			var dir=g.hero.to_local(dest)
			var angle=atan2(dir.x,-dir.z)
			var x=clampf(angle*92,-98,98)+320
			rect(216,22,208,3,ink)
			rect(x-5,17,11,12,ink)
			rect(x-3,19,7,8,teal if g.opened else gold)
		elif g.stage not in [6,9]:
			panel(283,12,74,26)
			txt(g.clock_label(g.run_seconds()),320,30,13,paper,true)
		if g.cover_hint>0:
			panel(259,95,122,22)
			txt("ПУСК РАКЕТЫ",320,110,12,gold,true)
		if g.warning>0:
			for side in [-1,1]:
				rect(319+side*25,171,3,18,red)
				rect(319+side*21,174,3,12,gold)
		if g.ttl>0 and not (g.stage==9 and g.time<2.3):
			panel(180,49,280,25)
			txt(g.notice,320,66,12,gold,true)
		if g.reload>0:
			rect(294,203,52,5,ink)
			rect(295,204,50*(1-g.reload/g.reload_duration()),3,gold)
		return
	rect(0,0,640,360,"10083084")
	panel(81,27,478,307)
	for side in [-1,1]:
		for i in range(6):
			rect(317+side*(143+i*12),51,7,5,gold if i<4 else red)
	txt("R   /   1 0       •       СЕКТОР   %02d"%(g.stage+1),320,58,12,teal,true)
	var title={"training":"ТРЕНИРОВКА","menu":"РЕАКТОР","dead":"СИСТЕМА ОТКЛЮЧЕНА","pause":"ПАУЗА","win":"ЯДРО ПОГАШЕНО"}[g.state]
	if g.practice and g.state=="win": title="СЕКТОР ПРОЙДЕН"
	txt(title,320,113,34 if g.state!="dead" else 27,gold,true)
	var resume=g.profile.active and not g.new_game
	var action="ПРОДОЛЖИТЬ" if resume else "НАЧАТЬ"
	var row="TAB    /    Сложность     •     "+g.MODES[g.challenge]
	var hint="Зачисти сектор и пройди через светящиеся ворота"
	match g.state:
		"training":
			row="<   %02d   /   %s   >"%[g.training+1,g.NAMES[g.training]]
			hint="Стрелки   выбор     TAB   %s     ESC   назад"%g.MODES[g.challenge]
			action="ТРЕНИРОВКА"
		"menu":
			if resume:
				row="Сектор %02d    /    "%(g.profile.checkpoint+1)+g.NAMES[g.profile.checkpoint]
				hint="N    /    Выбрать новую игру"
			elif g.new_game:
				hint="Enter заменит сохранение     •     N вернёт к нему"
			elif g.profile.records[g.challenge]>0:
				hint="Лучшее время   "+g.clock_label(g.profile.records[g.challenge])
		"win":
			row="10 / 10   •   "+g.clock_label(g.run_seconds())+"   •   "+("Рекорд" if not g.previous_record or ceili(g.profile.elapsed)<g.previous_record else "Победа")
			hint="Уничтожено %d   /   Потери %d   /   %s"%[g.score,g.profile.tries,g.MODES[g.challenge]]
			action="В МЕНЮ"
			if g.practice:
				row=g.NAMES[g.stage]+"   •   "+g.clock_label(g.training_time)
				hint="Потери   %d     /     Прогресс кампании сохранён"%g.training_fails
				action="К СЕКТОРАМ"
		"pause":
			row="R  заново   Q  выход   B  музыка "+["−","1","2"][g.profile.music_level]+"   M  звук "+("−" if g.muted else "+")
			hint="Мышь  − / =   %d%%       Обзор  [ / ]   %d°"%[round(g.sens*40000),g.profile.fov]
			action="ПРОДОЛЖИТЬ"
		"dead":
			row="Контрольная точка    /    "+g.NAMES[g.stage]
			hint="Стреляй разрядом по группе и уходи рывком"
			action="ПОВТОРИТЬ"
	txt(row,320,145,15,paper,true)
	txt(hint,320,167,12,teal,true)
	rect(115,183,410,1,"573662")
	txt("WASD   движение      SHIFT   рывок      ПРОБЕЛ   прыжок",320,206,12,paper,true)
	txt("ЛКМ   огонь     ПКМ   разряд     1 / 2   оружие     R   зарядить",320,226,12,paper,true)
	txt("ESC   пауза / выход     M   звук     B   музыка     F11   экран",320,246,12,teal,true)
	if g.state!="training": txt("F2   /   ВЫБОР СЕКТОРА",320,324,11,teal,true)
	rect(175,267,290,39,gold)
	txt("ENTER    /    "+action,320,292,15,ink,true)

func pair(x,y,w,h,c):
	rect(x,y,w,h,c)
	rect(-x-w,y,w,h,c)

func weapon():
	# Receiver and steel twin tubes, drawn on a two-pixel grid.
	for i in range(24):
		var x=12+floori(i*0.42)
		var y=-98+2*i
		pair(x-13,y,26,2,ink)
		pair(x-10,y,20,2,"66517d")
		pair(x-8,y,6,2,"b8a4c7")
		pair(x+4,y,6,2,"372744")
		if i<4 or i in [17,18,19]: pair(x-10,y,20,2,"413555")
	pair(7,-100,14,4,ink)
	pair(9,-96,10,2,paper)
	pair(32,-40,28,44,ink)
	for i in range(32):
		var w=34+floori(i*1.1)
		var y=-62+i*2
		pair(w-30,y,34,2,ink)
		pair(w-24,y,23,2,"bf4814")
		pair(w-19,y,16,2,gold)
		pair(w-9,y,5,2,"fff09a")
		if i in [10,11,15,16,20,21]: pair(w-16,y,9,2,ink)
	for i in range(12):
		pair(56+i,-22+2*i,18,2,ink)
		pair(61+i,-22+2*i,9,2,"7a4e79")
	rect(-21,-63,42,18,ink)
	rect(-15,-60,30,7,"56425b")
	rect(-11,-60,22,3,"e8b795")
	panel(-33,-47,66,56)
	rect(-26,-43,52,5,"e47210")
	rect(-19,-43,38,2,gold)
	rect(-23,-34,46,16,"382448")
	for j in range(3):
		rect(-19+j*14,-31,10,10,teal if g.charge*3>=j+1 else "624063")
		if g.charge*3>=j+1: rect(-17+j*14,-30,4,4,paper)
	for j in range(8): rect(-23+j*6,-12,4,6,gold if j<g.ammo else "56334f")


func rifle():
	pair(11,-104,6,25,ink)
	pair(12,-100,4,8,teal)
	rect(-19,-87,38,10,ink)
	for i in range(30):
		var y=-78+i*3
		var w=18+floori(i*0.81)
		rect(-w,y,2*w,4,ink)
		rect(-w+4,y,2*w-8,3,"303052")
		pair(w-10,y,6,3,"815580")
		if i<10 and i%2==1: rect(-9,y,18,3,ink)
		if i>7:
			pair(w-3,y,13,3,ink)
			pair(w,y,7,3,"ef4550")
			pair(w+1,y,3,3,"ffa549")
	panel(-21,-47,42,50)
	rect(-15,-41,30,17,"27546b")
	rect(-12,-38,24,4,teal)
	for j in range(3): rect(-11+j*8,-31,6,4,teal if g.charge*3>=j+1 else "705577")
	rect(-14,-18,28,5,"743245")
	rect(-14,-18,28*g.ammo/24.0,5,gold)
