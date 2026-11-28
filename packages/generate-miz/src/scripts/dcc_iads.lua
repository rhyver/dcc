local logName = 'DCC.IADS'

local function debugLog(message)
    env.info(logName .. ': ' .. tostring(message))
end

local function getStaticObject(name)
    if not name or name == "" or not StaticObject or not StaticObject.getByName then
        return nil
    end

    local object = StaticObject.getByName(name)
    if object and object:isExist() then
        return object
    end

    return nil
end

local function collectStaticObjects(names)
    local objects = {}
    for _, name in ipairs(names or {}) do
        local object = getStaticObject(name)
        if object then
            objects[#objects + 1] = object
        else
            debugLog('Skipping missing infrastructure object ' .. tostring(name))
        end
    end
    return objects
end

local function addPowerSources(element, powerSources)
    if not element or not element.addPowerSource then
        return
    end

    for _, powerSource in ipairs(powerSources) do
        element:addPowerSource(powerSource)
    end
end

local function addConnectionNodes(element, connectionNodes)
    if not element or not element.addConnectionNode then
        return
    end

    for _, connectionNode in ipairs(connectionNodes) do
        element:addConnectionNode(connectionNode)
    end
end

local function listContains(values, value)
    for _, candidate in ipairs(values or {}) do
        if candidate == value then
            return true
        end
    end
    return false
end

local function configureRadarElements(elements, powerSources, connectionNodes, alwaysOnSamTypes)
    for i = 1, #elements do
        local element = elements[i]
        addPowerSources(element, powerSources)
        addConnectionNodes(element, connectionNodes)

        if element.setHARMDetectionChance then
            element:setHARMDetectionChance(90)
        end
        if element.setCanEngageHARM then
            element:setCanEngageHARM(true)
        end
        local isAlwaysOn = element.getNatoName
            and element.setActAsEW
            and listContains(alwaysOnSamTypes, element:getNatoName())
        if isAlwaysOn then
            -- Acting as EW keeps the organic search radar live. The site remains weapons-free and
            -- can therefore acquire fast aircraft before they cross the edge of its kill zone.
            element:setActAsEW(true)
        end
    end
end

local function setupIads(config)
    if not SkynetIADS then
        debugLog('SkynetIADS is not loaded')
        return
    end

    if not mist or not mist.DBs then
        debugLog('MIST is not ready')
        return
    end

    local iads = SkynetIADS:create(config.name or 'DCC-Red-IADS')
    local commandCenters = collectStaticObjects(config.commandCenters)
    local powerSources = collectStaticObjects(config.powerSources)
    local connectionNodes = collectStaticObjects(config.connectionNodes)

    for _, commandCenter in ipairs(commandCenters) do
        local wrappedCommandCenter = iads:addCommandCenter(commandCenter)
        addPowerSources(wrappedCommandCenter, powerSources)
        addConnectionNodes(wrappedCommandCenter, connectionNodes)
    end

    local samSites = iads:addSAMSitesByPrefix(config.samPrefix or 'SAM-')
    iads:addEarlyWarningRadarsByPrefix(config.ewrPrefix or 'IADS-EWR-')
    local function addWarningRadar(unitName)
        if Unit.getByName(unitName) and not iads:getEarlyWarningRadarByUnitName(unitName) then
            return iads:addEarlyWarningRadar(unitName)
        end
    end

    -- Authored unit names are also used for campaign loss tracking.
    for _, unitName in ipairs(config.ewrUnitNames or {}) do
        addWarningRadar(unitName)
    end
    local ewRadars = iads:getEarlyWarningRadars()

    configureRadarElements(samSites, powerSources, connectionNodes, config.alwaysOnSamTypes)
    configureRadarElements(ewRadars, powerSources, connectionNodes)

    iads:activate()
    DCC_IADS = DCC_IADS or {}
    DCC_IADS.red = iads
    DCC_IADS.addBubbleSam = function(entry)
        if entry.side ~= 'red' or iads:getSAMSiteByGroupName(entry.groupName) then return end
        local ok, site = pcall(function() return iads:addSAMSite(entry.groupName) end)
        if ok and site then
            configureRadarElements({ site }, powerSources, connectionNodes, config.alwaysOnSamTypes)
        end
    end
    DCC_IADS.removeBubbleSam = function(entry)
        if entry.side ~= 'red' then return end
        for index = #iads.samSites, 1, -1 do
            local site = iads.samSites[index]
            if site:getDCSName() == entry.groupName then
                site:cleanUp()
                table.remove(iads.samSites, index)
            end
        end
        iads:buildRadarCoverage()
    end
    DCC_IADS.addBubbleEwr = function(entry)
        if entry.side ~= 'red' then return end
        for _, unit in ipairs(entry.units or {}) do
            local ok, radar = pcall(addWarningRadar, unit.name)
            if ok and radar then
                configureRadarElements({ radar }, powerSources, connectionNodes)
            end
        end
    end
    DCC_IADS.removeBubbleEwr = function(entry)
        if entry.side ~= 'red' then return end
        local removed = false
        for _, unit in ipairs(entry.units or {}) do
            for index = #iads.earlyWarningRadars, 1, -1 do
                local radar = iads.earlyWarningRadars[index]
                if radar:getDCSName() == unit.name then
                    radar:cleanUp()
                    table.remove(iads.earlyWarningRadars, index)
                    removed = true
                end
            end
        end
        if removed then iads:buildRadarCoverage() end
    end

    debugLog(
        string.format(
            'Activated %s with %d SAMs, %d EWRs, %d command centers, %d power sources, %d connection nodes',
            config.name or 'DCC-Red-IADS',
            #samSites,
            #ewRadars,
            #commandCenters,
            #powerSources,
            #connectionNodes
        )
    )
end

if DCC_IADS_CONFIG then
    setupIads(DCC_IADS_CONFIG)
else
    debugLog('No IADS config found')
end
