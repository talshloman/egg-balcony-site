// All Hebrew text that code puts on the screen.
export const T = {
  floor: (floor, level) => (floor === level ? `קומה ${floor}` : `קומה ${floor}, שלב ${level}`),
  goal: (left) => (left === 1 ? 'עוד פגיעה אחת' : `עוד ${left} פגיעות`),
  eggs: (n) => `נשארו ${n} ביצים. לחיצה פותחת תבנית חדשה`,
  reloading: 'פותח תבנית חדשה',
  climbed: (n) => `עולים לקומה ${n}!`,
  inside: { police: 'שוטר במדרגות!', suit: 'איש העסקים במדרגות!' },
  fooled: { police: 'השוטר לא מצא אותך!', suit: 'איש העסקים לא מצא אותך!' },
  escape: { up: 'סולם למעלה', down: 'חבל למטה' },
  price: (cost, missing) => (missing ? `חסרות ${missing} נקודות` : `${cost} נקודות`),
  alarm: (who, ways, cost) => {
    const keys = [ways.up && 'W סולם למעלה', ways.down && 'S חבל למטה'].filter(Boolean).join(', ');
    return `${T.inside[who]} ${ways.missing ? T.price(cost, ways.missing) : `${keys}, ${cost} נקודות`}`;
  },
  harder: 'נהיה חם ברחוב!',
  police: 'המשטרה בדרך!',
  caught: { police: 'המשטרה תפסה אותך', suit: 'איש העסקים עלה אליך' },
  record: 'שיא חדש!',
  best: (n) => `השיא שלך: ${n}`,
  toBest: (n) => (n > 0 ? `עוד ${n} לשיא` : 'השווית את השיא!'),
  close: 'השיא ממש קרוב!',
  missed: (n, best) => (n > 0 ? `חסרו לך ${n} נקודות לשיא (${best})` : `השווית את השיא (${best})`),
  share: 'לשתף ולאתגר',
  copied: 'הועתק, אפשר להדביק',
  shareText: (score, world, floor) => `${score} נקודות בביצים מהמרפסת! ${world === 'market' ? 'בשוק' : 'ברחוב'}, קומה ${floor}. מי עובר אותי באותו רחוב?`,
  duel: {
    dare: ({ score, world, easy }) => `לעבור ${score} נקודות ${world === 'market' ? 'בשוק' : 'ברחוב'}${easy ? ' (במצב נגיש)' : ''}`,
    toBeat: (n) => (n > 0 ? `עוד ${n} לניצחון` : n === 0 ? 'תיקו! עוד פגיעה' : 'מובילים בדו-קרב!'),
    ahead: 'עברת את החבר!',
    close: 'הניצחון ממש קרוב!',
    title: { won: 'ניצחת בדו-קרב!', tie: 'תיקו בדו-קרב!', lost: 'הפעם החבר ניצח' },
    detail: { won: (gap, theirs) => `${gap} נקודות מעל ${theirs}`, tie: (gap, theirs) => `בדיוק ${theirs}`, lost: (gap, theirs) => `חסרו ${gap} נקודות כדי להגיע ל-${theirs}` },
    share: {
      won: (mine, theirs) => `עברתי אותך בביצים מהמרפסת! ${mine} מול ${theirs}. אותו רחוב, תורך!`,
      tie: (mine) => `תיקו בביצים מהמרפסת! גם לי ${mine}. מי שובר?`,
      lost: (mine, theirs) => `עשיתי ${mine} מול ${theirs} בביצים מהמרפסת. מי מצליח לעבור?`,
    },
  },
  easy: (on) => `מצב נגיש: ${on ? 'פועל' : 'כבוי'}`,
  sound: (on) => `צליל: ${on ? 'פועל' : 'כבוי'}`,
  stats: (on) => `נתונים אנונימיים: ${on ? 'פועל' : 'כבוי'}`,
  meters: (n) => `${n} מ׳`,
};
