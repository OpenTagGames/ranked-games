"""Reads the packed time line of one player, written after the format on the science page of the data's source."""
import base64


class Bits:
    __slots__ = ('d', 'p', 'n')

    def __init__(self, data):
        self.d = data
        self.p = 0
        self.n = len(data)

    def end(self):
        return (self.p >> 3) >= self.n

    def bool(self):
        r = 0 if self.end() else (self.d[self.p >> 3] >> (7 - (self.p & 7))) & 1
        self.p += 1
        return r

    def fixed(self, bits):
        r = 0
        for _ in range(bits):
            r = (r << 1) | self.bool()
        return r

    def tally(self):
        r = 0
        while self.bool():
            r += 1
        return r

    def footer(self):
        size = self.fixed(2) << 3
        free = (8 - (self.p & 7)) & 7
        size |= free
        minimum = 0
        while free < size:
            minimum += 1 << free
            free += 8
        return self.fixed(size) + minimum


def b64(s):
    return base64.b64decode(s) if s else b''


NO_FLAG, OPP_FLAG, OPP_POTATO, NEUTRAL_FLAG, NEUTRAL_POTATO, TEMP_FLAG = range(6)


def player_events(blob, team, duration):
    # for powerup and powerdown the fourth value is the kind of power-up: 1, 2, 4 or 8
    """Yields (time, kind, team, flag) for one player's timeline. kinds: join quit switch grab capture mcapture
    powerup powerup_extend powerdown return tag drop pop prevent_on prevent_off button_on button_off block_on
    block_off end. team is the team at that moment (1 red, 2 blue, 0 none)."""
    r = Bits(b64(blob) if isinstance(blob, str) else blob)
    out = []
    time = 0
    flag = NO_FLAG
    powers = 0
    prevent = button = block = False
    while not r.end():
        if r.bool():
            if team:
                new_team = 0 if r.bool() else 3 - team
            else:
                new_team = 1 + r.bool()
        else:
            new_team = team
        drop_pop = r.bool()
        returns = r.tally()
        tags = r.tally()
        grab = (not flag) and r.bool()
        captures = r.tally()
        keep = (not drop_pop) and new_team and (new_team == team or not team) and (
            (not captures) or ((not flag) and (not grab)) or r.bool())
        if grab:
            new_flag = (1 + r.fixed(2)) if keep else TEMP_FLAG
        else:
            new_flag = flag
        powerups = r.tally()
        down = up = 0
        i = 1
        while i < 16:
            if powers & i:
                if r.bool(): down |= i
            elif powerups and r.bool():
                up |= i; powerups -= 1
            i <<= 1
        t_prev = r.bool(); t_btn = r.bool(); t_blk = r.bool()
        time += 1 + r.footer()
        if (not team) and new_team:
            team = new_team
            out.append((time, 'join', team, flag))
        for _ in range(returns): out.append((time, 'return', team, flag))
        for _ in range(tags): out.append((time, 'tag', team, flag))
        if grab:
            flag = new_flag
            out.append((time, 'grab', team, flag))
        if captures:
            for _ in range(captures):
                if keep or not flag:
                    out.append((time, 'mcapture', team, flag))
                else:
                    out.append((time, 'capture', team, flag)); flag = NO_FLAG; keep = True
        i = 1
        while i < 16:
            if down & i:
                powers ^= i; out.append((time, 'powerdown', team, i))
            elif up & i:
                powers |= i; out.append((time, 'powerup', team, i))
            i <<= 1
        for _ in range(powerups): out.append((time, 'powerup_extend', team, flag))
        if t_prev:
            out.append((time, 'prevent_off' if prevent else 'prevent_on', team, flag)); prevent = not prevent
        if t_btn:
            out.append((time, 'button_off' if button else 'button_on', team, flag)); button = not button
        if t_blk:
            out.append((time, 'block_off' if block else 'block_on', team, flag)); block = not block
        if drop_pop:
            if flag:
                out.append((time, 'drop', team, flag)); flag = NO_FLAG
            else:
                out.append((time, 'pop', team, flag))
        if new_team != team:
            if not new_team:
                out.append((time, 'quit', team, flag)); powers = 0
            else:
                out.append((time, 'switch', new_team, flag))
            flag = NO_FLAG
            team = new_team
    out.append((duration, 'end', team, flag))
    return out
