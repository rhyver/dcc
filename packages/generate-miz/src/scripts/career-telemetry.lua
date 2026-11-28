-- Sampled mission telemetry. No Export.lua access or per-frame polling is required.
-- Normal load is estimated from world velocity changes, gravity and the body's up axis.
DCC = DCC or {}
function DCC.createCareerTelemetry(configuredUnits)
    local usage, previous, limits = {}, {}, {}
    for _, entry in ipairs(configuredUnits or {}) do limits[entry.name] = entry end

    local function safe(callback)
        local ok, value = pcall(callback)
        if ok then return value end
    end
    local function finite(value)
        return type(value) == 'number' and value == value and math.abs(value) < math.huge
    end
    local function vector(value)
        return value and finite(value.x) and finite(value.y) and finite(value.z)
    end
    local function getUsage(name)
        if not usage[name] then
            usage[name] = { flightSeconds = 0, takeoffs = 0, landings = 0,
                weaponsReleased = 0, gunRoundsFired = 0, peakG = 1, minG = 1,
                overstressGSeconds = 0, hardLandings = 0, maxLandingSinkRate = 0 }
        end
        return usage[name]
    end
    local function gunRounds(unit)
        local ammo = safe(function() return unit:getAmmo() end)
        if not ammo then return nil end
        local total = 0
        for _, entry in ipairs(ammo) do
            if entry.desc and Weapon and Weapon.Category and entry.desc.category == Weapon.Category.SHELL then
                total = total + math.max(0, entry.count or 0)
            end
        end
        return total
    end
    local function sampleAmmo(name, unit)
        local prev = previous[name]
        if not prev then return end
        local rounds = gunRounds(unit)
        if prev.firing and rounds and prev.rounds then
            getUsage(name).gunRoundsFired = getUsage(name).gunRoundsFired + math.max(0, prev.rounds - rounds)
        end
        prev.rounds = rounds
    end
    local function touchdown(name, now, place)
        local prev = previous[name]
        if not prev or not prev.inAir or now - prev.time > 1 then return end
        if prev.lastLanding and now - prev.lastLanding < 3 then
            prev.inAir = false
            return
        end
        local stats = getUsage(name)
        local deck = place and safe(function() return place:getVelocity() end)
        local sink = math.max(0, -(prev.velocity.y - (vector(deck) and deck.y or 0)))
        -- Transition detection plus clearing inAir deduplicates wheel bounces and LAND events.
        stats.landings = stats.landings + 1
        stats.maxLandingSinkRate = math.max(stats.maxLandingSinkRate, sink)
        if sink > limits[name].hardLandingSinkRate then stats.hardLandings = stats.hardLandings + 1 end
        prev.inAir = false
        prev.lastLanding = now
    end
    local function sampleUnit(name, unit, now)
        local velocity = safe(function() return unit:getVelocity() end)
        local inAir = safe(function() return unit:inAir() end)
        if not vector(velocity) or type(inAir) ~= 'boolean' then return end
        local stats = getUsage(name)
        local prev = previous[name]
        -- DCS may return a new Lua object wrapper for the same unit on each lookup.
        local entityId = safe(function() return unit:getID() end) or name
        if prev and prev.entityId == entityId then
            local dt = now - prev.time
            sampleAmmo(name, unit)
            if dt > 0 and dt <= 1 then
                if prev.inAir then stats.flightSeconds = stats.flightSeconds + dt end
                if inAir and not prev.inAir and (not prev.lastLanding or now - prev.lastLanding > 3) then
                    stats.takeoffs = stats.takeoffs + 1
                end
                if not inAir and prev.inAir then touchdown(name, now) end
                if inAir and prev.inAir then
                    local position = safe(function() return unit:getPosition() end)
                    local up = position and position.y
                    if vector(up) then
                        local ax = (velocity.x - prev.velocity.x) / dt
                        local ay = (velocity.y - prev.velocity.y) / dt + 9.80665
                        local az = (velocity.z - prev.velocity.z) / dt
                        local g = (ax * up.x + ay * up.y + az * up.z) / 9.80665
                        -- Exclude teleport, respawn and collision spikes from the airborne estimate.
                        if finite(g) and math.abs(g) <= 30 then
                            stats.peakG = math.max(stats.peakG, g)
                            stats.minG = math.min(stats.minG, g)
                            stats.overstressGSeconds = stats.overstressGSeconds +
                                (math.max(0, g - limits[name].positiveGLimit) +
                                 math.max(0, limits[name].negativeGLimit - g)) * dt
                        end
                    end
                end
            end
        else
            previous[name] = { entityId = entityId, rounds = gunRounds(unit) }
            prev = previous[name]
        end
        prev.velocity = { x = velocity.x, y = velocity.y, z = velocity.z }
        prev.inAir, prev.time = inAir, now
    end
    local tracker = { usage = usage }
    function tracker.sample(now)
        for name, _ in pairs(limits) do
            local unit = safe(function() return Unit.getByName(name) end)
            if unit and safe(function() return unit:isExist() end) then
                safe(function() sampleUnit(name, unit, now) end)
            else
                previous[name] = nil -- respawns must not create a velocity spike or charge a gap
            end
        end
    end
    function tracker.event(event, now)
        local unit = event.initiator
        local name = unit and safe(function() return unit:getName() end)
        if not name or not limits[name] then return end
        local events = world.event
        if event.id == events.S_EVENT_LAND or
           (events.S_EVENT_RUNWAY_TOUCH and event.id == events.S_EVENT_RUNWAY_TOUCH) then
            touchdown(name, now, event.place)
        elseif event.id == events.S_EVENT_SHOT then
            local desc = event.weapon and safe(function() return event.weapon:getDesc() end)
            if desc and Weapon and Weapon.Category and
               (desc.category == Weapon.Category.MISSILE or desc.category == Weapon.Category.ROCKET or
                desc.category == Weapon.Category.BOMB or
                (Weapon.Category.TORPEDO and desc.category == Weapon.Category.TORPEDO)) then
                getUsage(name).weaponsReleased = getUsage(name).weaponsReleased + 1
            end
        elseif events.S_EVENT_SHOOTING_START and event.id == events.S_EVENT_SHOOTING_START then
            if not previous[name] then tracker.sample(now) end
            sampleAmmo(name, unit)
            if previous[name] then previous[name].firing = true end
        elseif events.S_EVENT_SHOOTING_END and event.id == events.S_EVENT_SHOOTING_END then
            sampleAmmo(name, unit)
            if previous[name] then previous[name].firing = false end
        end
    end
    return tracker
end
