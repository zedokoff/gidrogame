extends RefCounted

var atlas={}
func surface(mesh:MeshInstance3D,base:String,zone:int,index:int,wall:bool):
	var id=base+"_"+str(zone)+"_"+str(index)+"_"+str(wall)
	if not atlas.has(id):
		var rng=RandomNumberGenerator.new()
		rng.seed=121*zone+index
		var c=Color(base).darkened(0.016*index)
		var tile=Image.create_empty(64,64,false,Image.FORMAT_RGBA8)
		tile.fill(c)
		var stone=zone in [0,8]
		var dark=c.darkened(0.24)
		var edge=c.lightened(0.15)
		if wall or not stone:
			tile.fill_rect(Rect2i(0,0,64,2),edge)
			tile.fill_rect(Rect2i(0,62,64,2),dark)
			tile.fill_rect(Rect2i(62,0,2,64),dark)
			tile.fill_rect(Rect2i(0,0,1,64),edge)
		if wall:
			for y in [12,47]:
				tile.fill_rect(Rect2i(0,y,64,1),dark)
				tile.fill_rect(Rect2i(0,y+1,64,1),edge)
			if not stone:
				for x in [6,54]:
					for y in [5,54]:
						tile.fill_rect(Rect2i(x,y,4,4),dark)
						tile.fill_rect(Rect2i(x,y,3,2),edge)
				if index==1:
					for y in range(24,36,3):
						tile.fill_rect(Rect2i(9,y,23,2),dark)
		elif zone in [1,3,4,7,9]:
			for x in [5,57]:
				for y in [5,57]:
					tile.fill_rect(Rect2i(x,y,2,2),dark)
			if zone==4:
				for y in [16,32,48]:
					tile.fill_rect(Rect2i(0,y,64,2),dark)
		for j in range(28 if stone else 10):
			var x=rng.randi_range(2,52)
			var y=rng.randi_range(2,58)
			var shade=c.darkened(rng.randf_range(0.04,0.12)) if j%2==0 else c.lightened(0.09)
			tile.fill_rect(Rect2i(x,y,rng.randi_range(2,8),rng.randi_range(1,3)),shade)
			if stone: tile.fill_rect(Rect2i(x+4,y+2,4,1),shade)
		tile.generate_mipmaps()
		var mat=StandardMaterial3D.new()
		mat.albedo_texture=ImageTexture.create_from_image(tile)
		mat.texture_filter=BaseMaterial3D.TEXTURE_FILTER_NEAREST_WITH_MIPMAPS
		mat.specular_mode=BaseMaterial3D.SPECULAR_DISABLED
		atlas[id]=mat
	mesh.material_override=atlas[id]
