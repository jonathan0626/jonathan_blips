-- Exercise the production client in isolated Lua environments.
local checks = 0
local function check(value, name)
    assert(value, name)
    checks = checks + 1
end

local function vector3(x, y, z) return { x = x, y = y, z = z } end

local function boot(edit)
    local m = {
        map = {}, commands = {}, events = {}, callbacks = {}, timers = {}, warnings = {},
        player = vector3(-270, 26, 8), routes = {}, focus = {}, removed = {}, threads = 0,
    }
    local label
    local env = setmetatable({
        vector3 = vector3,
        print = function(line) table.insert(m.warnings, line) end,
        GetCurrentResourceName = function() return 'renamed_blips' end,
        GetGameTimer = function() return -1 end,
        PlayerPedId = function() return 15 end,
        GetEntityCoords = function(ped) assert(ped == 15) return m.player end,
        AddBlipForCoord = function(x, y, z)
            if m.failCreation then m.failCreation = false return 0 end
            table.insert(m.map, vector3(x, y, z))
            return #m.map
        end,
        SetBlipSprite = function(h, id) m.map[h].id = id end,
        SetBlipDisplay = function(h, value) m.map[h].display = value end,
        SetBlipColour = function(h, value) m.map[h].colour = value end,
        SetBlipScale = function(h, value) m.map[h].scale = value end,
        SetBlipAsShortRange = function(h, value) m.map[h].shortRange = value end,
        BeginTextCommandSetBlipName = function(kind) assert(kind == 'STRING') label = nil end,
        AddTextComponentString = function(value) label = value end,
        EndTextCommandSetBlipName = function(h) m.map[h].title = label end,
        DoesBlipExist = function(h) return m.map[h] ~= nil end,
        RemoveBlip = function(h) assert(m.map[h]) m.map[h] = nil table.insert(m.removed, h) end,
        SetNewWaypoint = function(x, y) table.insert(m.routes, { x = x, y = y }) end,
        RegisterCommand = function(name, fn, restricted)
            assert(not m.commands[name] and not restricted)
            m.commands[name] = fn
        end,
        RegisterNUICallback = function(name, fn) m.callbacks[name] = fn end,
        AddEventHandler = function(name, fn) m.events[name] = fn end,
        CreateThread = function(fn) m.threads = m.threads + 1 fn() end,
        SetTimeout = function(ms, fn) assert(ms == 5000) table.insert(m.timers, fn) end,
        SetNuiFocus = function(keyboard, cursor)
            assert(keyboard == cursor)
            table.insert(m.focus, keyboard)
        end,
        SendNUIMessage = function(data) m.frame = data end,
    }, { __index = _G })
    assert(loadfile('config.lua', 't', env))()
    m.config = env.Config
    if edit then edit(m.config, m) end
    assert(loadfile('client/main.lua', 't', env))()
    function m.call(name, data)
        local reply, player
        m.callbacks[name](data, function(result)
            assert(reply == nil and type(result.ok) == 'boolean')
            reply = result.ok
            player = result.player
        end)
        assert(reply ~= nil, 'Missing callback reply')
        return reply, player
    end
    return m
end

local m = boot()
check(m.threads == 1 and #m.timers == 0, 'one initialization pass and no idle timers')
check(#m.map == 6 and #m.warnings == 0, 'all original markers load')
check(m.call('ready') and not m.frame, 'ready when closed stays hidden')
m.commands.blips()
local first = m.frame
check(first.action == 'show' and #first.items == 6 and first.id > 0, 'directory in config order')
check(first.player.x == -270 and first.player.y == 26 and #m.focus == 0, 'snapshot before focus')
for i, row in ipairs(m.config.blips) do
    local marker, entry = m.map[i], first.items[i]
    local pos = row.place
    check(marker.x == pos.x and marker.y == pos.y and marker.z == pos.z, 'world coordinates')
    check(marker.scale == row.scale and marker.id == row.id and marker.colour == row.colour, 'marker styling')
    check(marker.display == 4 and marker.shortRange and marker.title == row.title, 'formatted map label')
    check(entry.x == pos.x and entry.y == pos.y and entry.z == pos.z and entry.index == i, 'directory axes')
    check(entry.title == row.title:gsub('~%w+~', '') and entry.icon == row.icon
        and entry.category == row.category, 'plain directory label and category')
    check(row.blip == nil, 'runtime handles stay out of config')
end

local id = first.id
check(not m.call('rendered', nil) and not m.call('rendered', {id = id + 1}), 'stale focus')
check(not m.call('waypoint', {id = id, index = 1}), 'no waypoint before render')
check(m.call('rendered', {id = id}) and m.focus[1] == true, 'take focus once rendered')
check(m.call('rendered', {id = id}) and #m.focus == 1, 'idempotent render')
for _, bad in ipairs({0, -1, 2.5, 7, '1', {}, false}) do
    check(not m.call('waypoint', {id = id, index = bad}), 'invalid index')
end
check(not m.call('waypoint', {id = id, x = 0, y = 0}) and #m.routes == 0, 'no arbitrary coordinates')
check(m.call('waypoint', {id = id, index = 2, x = 10, y = 20}), 'route selected')
check(m.routes[1].x == 5289.5561523438 and m.routes[1].y == -5576.6752929688, 'GPS uses original east and south coordinates')
check(m.frame.action == 'close' and m.focus[2] == false, 'successful route releases focus')
check(not m.call('waypoint', {id = id, index = 2}) and #m.routes == 1, 'no duplicate submission')

m.commands.blips()
local previous = m.frame.id
m.call('rendered', {id = previous})
m.player = vector3(123, -321, 0)
m.call('ready')
local fresh = m.frame.id
check(fresh ~= previous and m.focus[4] == false and m.frame.player.y == -321, 'reload refreshes player and focus')
check(not m.call('close', {id = previous}) and not m.call('waypoint', {id = previous, index = 1}), 'stale callbacks')
m.timers[2]()
check(m.frame.id == fresh, 'old timeout cannot close newer panel')
m.call('rendered', {id = fresh})
m.timers[3]()
check(m.frame.id == fresh and m.call('close', {id = fresh}), 'rendered panel remains until cancelled')
check(m.focus[6] == false and #m.routes == 1, 'cancel leaves waypoint unchanged')
m.commands.blips()
m.timers[4]()
check(m.frame.action == 'close' and #m.focus == 6, 'missing view never takes focus')
m.commands.blips()
m.commands.blips()
check(m.frame.action == 'close' and #m.focus == 6, 'command toggles off without touching foreign focus')

m.commands.blips()
m.call('rendered', {id = m.frame.id})
m.events.onResourceStop('different')
check(#m.removed == 0 and m.focus[7] == true, 'ignore other resources')
m.map[3] = nil
m.events.onClientResourceStop('renamed_blips')
m.events.onResourceStop('renamed_blips')
check(next(m.map) == nil and #m.removed == 5, 'stop removes only extant handles once')
check(#m.focus == 8 and m.focus[8] == false and m.frame.action == 'close', 'release focus on stop')

local custom = boot(function(config)
    config.command = 'guide'
    local rows = config.blips
    rows[1].enabled = false
    rows[2] = nil
    rows[3].shortRange = false
    rows[3].icon, rows[3].category = nil, nil
    rows[4] = rows[3]
    rows[5].scale = math.huge
    rows[6].colour = -1
    rows[7] = false
    rows[8] = {title = '~y~'}
    rows[9] = {title = 'A', place = vector3(0, 0/0, 1)}
    rows[10] = {title = 'B', place = vector3(3, 6, 1), id = 2.5, colour = 1, scale = 1}
end)
custom.commands.guide()
check(#custom.map == 1 and custom.map[1].shortRange == false, 'validation, deduplication and range override')
check(#custom.warnings == 7 and custom.frame.items[1].index == 3, 'sparse config retains source index')
check(custom.frame.items[1].category == '其他' and custom.frame.items[1].icon == 'pin', 'legacy row defaults')
local ticket = custom.frame.id
custom.call('rendered', {id = ticket})
check(not custom.call('waypoint', {id = ticket, index = 1}), 'disabled entries not addressable')
check(custom.call('waypoint', {id = ticket, index = 3}) and custom.routes[1].x == -4600, 'valid sparse target')
local only = boot(function(c) c.command = false end)
check(next(only.commands) == nil and #only.map == 6, 'map-only mode')
local invalid = boot(function(c) c.command = '/guide' end)
check(next(invalid.commands) == nil and #invalid.map == 6, 'reject slash in command name')
local empty = boot(function(c) c.blips = {} end)
check(next(empty.commands) == nil and #empty.map == 0, 'empty catalogue')
local failure = boot(function(_, mock) mock.failCreation = true end)
failure.commands.blips()
check(#failure.map == 5 and failure.frame.items[1].index == 2, 'creation failure isolated')
local moving = boot()
moving.commands.blips()
local view = { id = moving.frame.id }
check(not moving.call('position', view), 'no refresh before focus')
moving.call('rendered', view)
moving.player = vector3(310, -52, 9)
local ok, point = moving.call('position', {id = view.id, x = 900, y = 900})
check(ok and point.x == 310 and point.y == -52 and point.z == nil, 'use live client position only')
check(#moving.focus == 1 and #moving.map == 6 and #moving.routes == 0, 'refresh does not reset focus, map or GPS')
moving.player = vector3(0/0, 0, 0)
check(not moving.call('position', view), 'reject unavailable position')
moving.call('close', view)
check(moving.frame.id == view.id, 'close is addressed to the active view')
moving.commands.blips()
check(moving.frame.action == 'close', 'invalid position does not open a broken directory')
moving.player = vector3(0, 5, 1)
moving.commands.blips()
moving.call('rendered', {id = moving.frame.id})
check(not moving.call('position', view), 'stale view cannot read position')
print(('%d blip checks passed'):format(checks))
