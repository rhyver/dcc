"""Run with python -m pip install lupa, then python tools/test_career_telemetry.py.
Executes the mission collector against a mocked DCS API using Lua 5.1.
"""
from pathlib import Path
import unittest
from lupa.lua51 import LuaRuntime

ROOT = Path(__file__).resolve().parents[1]

class TelemetryTests(unittest.TestCase):
    def setUp(self):
        self.lua = LuaRuntime()
        self.lua.execute((ROOT / 'src/scripts/career-telemetry.lua').read_text())
        self.lua.execute('''
            world = { event = { S_EVENT_SHOT=1, S_EVENT_LAND=2, S_EVENT_RUNWAY_TOUCH=3,
                S_EVENT_SHOOTING_START=4, S_EVENT_SHOOTING_END=5 } }
            Weapon = { Category = { SHELL=0, MISSILE=1, ROCKET=2, BOMB=3 } }
            unit = { velocity={x=100,y=0,z=0}, up={x=0,y=1,z=0}, air=false, rounds=100, exists=true }
            function unit:getName() return 'Own' end
            function unit:isExist() return self.exists end
            function unit:inAir() return self.air end
            function unit:getVelocity() return self.velocity end
            function unit:getPosition() return { y=self.up } end
            function unit:getAmmo() return { {desc={category=0},count=self.rounds} } end
            Unit = { getByName=function(name) if name=='Own' then return unit end end }
            tracker = DCC.createCareerTelemetry({{name='Own',positiveGLimit=6,negativeGLimit=-2,hardLandingSinkRate=3}})
            function step(t, vy, air)
                unit.velocity.y=vy; unit.air=air; tracker.sample(t)
            end
            function event(id, t, weapon, place)
                tracker.event({id=id,initiator=unit,weapon=weapon,place=place},t)
            end
        ''')

    def value(self, field):
        return self.lua.eval('tracker.usage.Own.' + field)

    def test_flight_time_cycles_and_level_flight(self):
        self.lua.execute('step(0,0,false); step(0.2,0,true); step(0.4,0,true); step(0.6,0,true)')
        self.assertAlmostEqual(self.value('flightSeconds'), 0.4)
        self.assertEqual(self.value('takeoffs'), 1)
        self.assertAlmostEqual(self.value('peakG'), 1)
        self.assertEqual(self.value('overstressGSeconds'), 0)

    def test_positive_and_negative_g(self):
        self.lua.execute('step(0,0,true); step(0.2,8*9.80665*0.2,true); step(0.4,4*9.80665*0.2,true)')
        self.assertAlmostEqual(self.value('peakG'), 9)
        self.assertAlmostEqual(self.value('minG'), -3)
        self.assertAlmostEqual(self.value('overstressGSeconds'), 0.8)

    def test_hard_landing_deduplicates_events_and_bounces(self):
        self.lua.execute('''
            step(0,-4,true); step(0.2,-4,true); event(3,0.3); unit.air=false;
            event(2,0.4); tracker.sample(0.4); step(0.6,-4,true); step(0.8,0,false)
        ''')
        self.assertEqual(self.value('landings'), 1)
        self.assertEqual(self.value('hardLandings'), 1)
        self.assertEqual(self.value('maxLandingSinkRate'), 4)

    def test_soft_landing_and_moving_deck(self):
        self.lua.execute('step(0,-4,true); event(3,0.1,nil,{getVelocity=function() return {x=0,y=-2,z=0} end})')
        self.assertEqual(self.value('landings'), 1)
        self.assertEqual(self.value('hardLandings'), 0)
        self.assertEqual(self.value('maxLandingSinkRate'), 2)

    def test_weapons_and_gun_rounds_are_not_double_counted(self):
        self.lua.execute('''
            step(0,0,false); event(4,0.1); unit.rounds=70; tracker.sample(0.2);
            unit.rounds=50; event(5,0.3); tracker.sample(0.4);
            event(1,0.5,{getDesc=function() return {category=1} end});
            event(1,0.6,{getDesc=function() return {category=0} end});
            unit.rounds=100; tracker.sample(0.6); unit.rounds=90; tracker.sample(0.8)
        ''')
        self.assertEqual(self.value('gunRoundsFired'), 50)
        self.assertEqual(self.value('weaponsReleased'), 1)

    def test_missing_units_and_gaps_do_not_invent_flight_time_or_g(self):
        self.lua.execute('step(0,0,true); step(30,100,true); unit.exists=false; tracker.sample(31); unit.exists=true; step(32,0,true)')
        self.assertEqual(self.value('flightSeconds'), 0)
        self.assertEqual(self.value('overstressGSeconds'), 0)

    def test_inverted_flight_and_invalid_velocity(self):
        self.lua.execute('step(0,0,true); unit.up.y=-1; step(0.2,0,true); unit.velocity.y=0/0; tracker.sample(0.4)')
        self.assertAlmostEqual(self.value('minG'), -1)
        self.assertAlmostEqual(self.value('flightSeconds'), 0.2)

    def test_new_wrappers_for_the_same_unit_preserve_measurements(self):
        self.lua.execute('''
            unit.id=1; function unit:getID() return self.id end
            Unit.getByName=function(name)
                if name~='Own' then return nil end
                return setmetatable({}, {__index=unit})
            end
            step(0,0,true); step(0.2,0,true); step(0.4,0,true)
        ''')
        self.assertAlmostEqual(self.value('flightSeconds'), 0.4)
        self.lua.execute('unit.id=2; step(0.6,100,true)')
        self.assertEqual(self.value('overstressGSeconds'), 0)

    def test_packaged_state_script_compiles_on_lua51(self):
        source = (ROOT / 'src/scripts/career-telemetry.lua').read_text() + '\n' + (ROOT / 'src/scripts/state.lua').read_text()
        self.lua.compile(source)

if __name__ == '__main__':
    unittest.main()
