extends RefCounted

const PATH="user://sector_v2.cfg"
var cfg=ConfigFile.new()
var file_path=PATH
var active=false
var checkpoint=0
var stats=[100,40,0,0]
var records=[0,0,0]
var elapsed=0.0
var tries=0
var sensitivity=0.0025
var silence=false
var music_level=1
var fov=74
var difficulty=1
var enabled=false

func read_data(path=PATH):
	file_path=path
	enabled=true
	if cfg.load(file_path)!=OK: return
	sensitivity=clampf(float(cfg.get_value("options","mouse",0.0025)),0.0005,0.007)
	music_level=clampi(int(cfg.get_value("options","music_level",1)),0,2)
	silence=cfg.get_value("options","mute",false)==true
	fov=clampi(int(cfg.get_value("options","fov",74)),60,90)
	elapsed=maxf(0,float(cfg.get_value("game","seconds",0)))
	tries=maxi(0,int(cfg.get_value("game","tries",0)))
	for j in range(3): records[j]=maxi(0,int(cfg.get_value("records",str(j),0)))
	difficulty=clampi(int(cfg.get_value("game","mode",1)),0,2)
	var level=int(cfg.get_value("game","level",-1))
	var values=cfg.get_value("game","stats",[])
	if level<0 or level>9 or not values is Array or values.size()!=4: return
	for val in values:
		if typeof(val)!=TYPE_INT: return
	if values[0]<1 or values[0]>100 or values[1]<0 or values[1]>100 or values[2]<0 or values[3]<0 or values[3]>3: return
	checkpoint=level
	stats=values.duplicate()
	active=true

func commit():
	if not enabled: return OK
	cfg.set_value("options","mouse",sensitivity)
	cfg.set_value("options","music_level",music_level)
	cfg.set_value("options","mute",silence)
	cfg.set_value("options","fov",fov)
	cfg.set_value("game","level",checkpoint if active else -1)
	cfg.set_value("game","stats",stats)
	cfg.set_value("game","mode",difficulty)
	cfg.set_value("game","seconds",elapsed)
	cfg.set_value("game","tries",tries)
	for j in range(3): cfg.set_value("records",str(j),records[j])
	var tmp=file_path+".new"
	var error=cfg.save(tmp)
	if error!=OK: return error
	return DirAccess.rename_absolute(ProjectSettings.globalize_path(tmp),ProjectSettings.globalize_path(file_path))
