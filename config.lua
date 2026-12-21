Config = {}

-- Set this to false for map icons only. Omit the leading slash.
Config.command = 'blips'

-- Keep GTA formatting in title. The directory displays plain text.
-- Optional flags: enabled = false hides an entry, shortRange = false
-- keeps a distant blip visible on the minimap.
Config.blips = {
    {
        title = '協會｜餐廳', category = '協會', icon = 'restaurant',
        id = 889, colour = 53, scale = 0.6,
        place = vector3(2385.5224609375, 3083.8376464844, 48.154270172119),
    },
    {
        title = '~y~採礦點~s~｜硫磺', category = '採集', icon = 'pickaxe',
        id = 766, colour = 46, scale = 0.8,
        place = vector3(5289.5561523438, -5576.6752929688, 60.583236694336),
    },
    {
        title = '~y~實驗島嶼~s~｜紅哥', category = '探索', icon = 'island',
        id = 836, colour = 43, scale = 0.8,
        place = vector3(-4600.0, -1600.0, -5.0),
    },
    {
        title = '~o~坐騎捕獲區~s~｜星之卡比', category = '坐騎', icon = 'mount',
        id = 898, colour = 41, scale = 0.8,
        place = vector3(4843.9165039062, -4597.9521484375, 17.173532485962),
    },
    {
        title = '~o~坐騎捕獲區~s~｜棕熊', category = '坐騎', icon = 'bear',
        id = 898, colour = 41, scale = 0.8,
        place = vector3(-782.86761474609, 1911.1505126953, 168.23004150391),
    },
    {
        title = '~o~坐騎捕獲區~s~｜馬匹', category = '坐騎', icon = 'horse',
        id = 898, colour = 41, scale = 0.8,
        place = vector3(2083.3684082031, 5089.5307617188, 44.148868560791),
    },
}
