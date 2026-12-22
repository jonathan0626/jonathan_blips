local handles, items, byIndex = {}, {}, {}
local session, stopped
local serial = GetGameTimer() & 0x7fffffff

local function finite(n)
    return type(n) == 'number' and n > -math.huge and n < math.huge
end

local function integer(n)
    return type(n) == 'number' and math.tointeger(n) and n >= 0 and n <= 0x7fffffff
end

local function text(s)
    return type(s) == 'string' and s:gsub('~[%w_]+~', ''):match('^%s*(.-)%s*$') or ''
end

local function add(index, row, seen)
    if type(row) ~= 'table' then return 'expected a table' end
    if row.enabled == false then return end
    if row.enabled ~= nil and row.enabled ~= true then return 'invalid enabled flag' end
    if row.shortRange ~= nil and type(row.shortRange) ~= 'boolean' then return 'invalid shortRange' end
    local title, pos = text(row.title), row.place
    if title == '' then return 'missing title' end
    if type(pos) ~= 'vector3' and type(pos) ~= 'table' then return 'missing coordinates' end
    if not finite(pos.x) or not finite(pos.y) or not finite(pos.z) then return 'invalid coordinates' end
    if not integer(row.id) or not integer(row.colour) then return 'invalid sprite or colour' end
    if not finite(row.scale) or row.scale <= 0 then return 'invalid scale' end

    local key = ('%a:%a:%a:%d:%s'):format(pos.x, pos.y, pos.z, row.id, title)
    if seen[key] then return 'duplicate marker' end
    local handle = AddBlipForCoord(pos.x, pos.y, pos.z)
    if not handle or handle == 0 then return 'could not create marker' end
    handles[#handles + 1] = handle
    seen[key] = true
    SetBlipSprite(handle, row.id)
    SetBlipDisplay(handle, 4)
    SetBlipScale(handle, row.scale + 0.0)
    SetBlipColour(handle, row.colour)
    SetBlipAsShortRange(handle, row.shortRange ~= false)
    BeginTextCommandSetBlipName('STRING')
    AddTextComponentString(row.title)
    EndTextCommandSetBlipName(handle)

    local category, icon = text(row.category), text(row.icon)
    local item = {
        index = index, title = title,
        category = category ~= '' and category or '其他',
        icon = icon ~= '' and icon or 'pin',
        x = pos.x, y = pos.y, z = pos.z,
    }
    byIndex[index] = item
    items[#items + 1] = item
end

local function close()
    local previous = session
    if not previous then return end
    session = nil
    if previous.focused then SetNuiFocus(false, false) end
    SendNUIMessage({ action = 'close', id = previous.id })
end

local function position()
    local player = GetEntityCoords(PlayerPedId())
    if player and finite(player.x) and finite(player.y) then
        return { x = player.x, y = player.y }
    end
end

local function show()
    if stopped or #items == 0 then return end
    local player = position()
    if not player then return end
    serial = serial % 0x7fffffff + 1
    local active = { id = serial }
    session = active
    SendNUIMessage({
        action = 'show', id = active.id, items = items,
        player = player,
    })
    -- Never take keyboard or mouse focus before this view has rendered.
    SetTimeout(5000, function()
        if session == active and not active.focused then close() end
    end)
end

RegisterNUICallback('ready', function(_, cb)
    if session then
        close()
        show()
    end
    cb({ ok = true })
end)

local function bind(action, handler)
    RegisterNUICallback(action, function(data, cb)
        if not session or type(data) ~= 'table' or data.id ~= session.id then
            return cb({ ok = false })
        end
        local ok, player = handler(data)
        cb({ ok = ok, player = player })
    end)
end

bind('rendered', function()
    if not session.focused then
        session.focused = true
        SetNuiFocus(true, true)
    end
    return true
end)

bind('close', function()
    close()
    return true
end)

-- Sample only when requested. Keep the active session and its map handles.
bind('position', function()
    if not session.focused then return false end
    local player = position()
    return player ~= nil, player
end)

bind('waypoint', function(data)
    -- Use the rendered entry's original index, independent of filtering or sorting.
    local item = byIndex[data.index]
    if not session.focused or not item then return false end
    SetNewWaypoint(item.x, item.y)
    close()
    return true
end)

CreateThread(function()
    if stopped then return end
    -- Sort only once and preserve the original indices, including gaps.
    local indices, seen = {}, {}
    for i in pairs(Config.blips) do
        if integer(i) and i > 0 then indices[#indices + 1] = i end
    end
    table.sort(indices)
    for _, i in ipairs(indices) do
        local problem = add(i, Config.blips[i], seen)
        if problem then print(('[jonathan_blips] Skipped entry %d (%s)'):format(i, problem)) end
    end
    if #items == 0 then return print('[jonathan_blips] No enabled map markers') end
    if not Config.command then return end
    if type(Config.command) ~= 'string' or not Config.command:match('^[%w_-]+$') then
        return print('[jonathan_blips] Set Config.command to a command name without a slash, or false')
    end
    RegisterCommand(Config.command, function()
        if session then close() else show() end
    end, false)
end)

local function cleanup(resource)
    if resource ~= GetCurrentResourceName() or stopped then return end
    stopped = true
    close()
    for _, handle in ipairs(handles) do
        if DoesBlipExist(handle) then RemoveBlip(handle) end
    end
end

AddEventHandler('onResourceStop', cleanup)
AddEventHandler('onClientResourceStop', cleanup)
