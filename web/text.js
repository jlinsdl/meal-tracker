// Every word on the page, in both languages. Keys must match; test/web.test.js checks this.
const number = (value) => Math.round(value).toLocaleString("en-US");
const amount = (value, unit) => `${number(value)} ${unit}`;

const zh = {
  title: "Meal Tracker 畫面預覽",
  locale: "zh-TW",
  weekday: "narrow",

  "preview.note": "畫面預覽，內容都是假資料",
  "preview.restart": "從頭看一次",
  "preview.state": "儀表板狀態",
  "preview.ready": "一般",
  "preview.empty": "還沒有紀錄",
  "preview.adjust": "有調整建議",
  "preview.over": "有項目超過",
  "preview.loading": "載入中",
  "preview.error": "連線失敗",
  "preview.soon": "預覽畫面不會真的執行",

  "nav.label": "主選單",
  "nav.language": "語言",
  "nav.today": "今天",
  "nav.body": "狀態",
  "nav.goals": "目標",
  "nav.connect": "連接",

  "login.title": "傳一張餐點照片，就知道今天還缺什麼",
  "login.lead": "把照片傳給你的 Claude，它會估算熱量和營養、記下來，再回覆你今天的進度。",
  "login.google": "使用 Google 登入",
  "login.invite": "只有收到邀請的人可以登入，而且要年滿 18 歲。",
  "login.sample": "範例",
  "data.title": "我們會存什麼",
  "data.kept": "會存",
  "data.keptText": "你填的身體狀態、目標、餐點估算和體重",
  "data.not": "不會存",
  "data.notText": "餐點照片、Email、姓名",
  "data.who": "誰看得到",
  "data.whoText": "只有你，其他使用者看不到",
  "data.leave": "不想用了",
  "data.leaveText": "隨時可以匯出，或刪除全部資料",

  "step.1": "第 1 步，共 3 步",
  "step.2": "第 2 步，共 3 步",
  "step.3": "第 3 步，共 3 步",

  "body.title": "你現在的狀態",
  "body.lead": "用來估算你一天需要多少熱量。之後隨時可以改。",
  "body.height": "身高",
  "body.weight": "現在體重",
  "body.weightHint": "體重請用早上起床上完廁所、吃東西前量的數字。",
  "body.birth": "出生年（西元）",
  "body.sex": "生理性別",
  "body.female": "女性",
  "body.male": "男性",
  "body.sexHint": "兩者的基礎代謝公式不同，只用在計算。",
  "body.activity": "運動以外的平常活動",
  "body.sitting": "多半坐著",
  "body.sittingText": "上課、辦公室工作",
  "body.moving": "常走動",
  "body.movingText": "店員、老師、護理",
  "body.physical": "體力工作",
  "body.physicalText": "搬運、工地、農務",
  "body.sessions": "每週運動幾次",
  "body.times": (n) => (n ? `${n} 次` : "沒有運動"),
  "body.next": "下一步：設定目標",
  "body.save": "儲存",
  "body.saved": "已儲存，建議目標也重新算好了",
  "account.title": "我的資料",
  "account.export": "匯出全部資料",
  "account.signOut": "登出",
  "account.delete": "刪除帳號和資料",

  "goals.title": "你的目標",
  "goals.weight": "目標體重",
  "goals.date": "希望達成的日期",
  "goals.daily": "每天的攝取目標",
  "goals.dailyText": "這是依你的狀態算出的建議，每一項都可以自己改。",
  "goals.howTitle": "建議值怎麼算的",
  "goals.how": (resting, daily) =>
    `你休息時一天約消耗 ${amount(resting, "kcal")}，加上活動和運動約 ${amount(daily, "kcal")}，再依體重目標調整。蛋白質依體重計算，脂肪約占熱量的四分之一，其餘是碳水。`,
  "goals.hold": "維持現在的體重。",
  "goals.pace": (weeks, change, perWeek) => {
    const verb = change > 0 ? "增加" : "減少";
    return `${weeks} 週${verb} ${Math.abs(change).toFixed(1)} kg，平均每週${verb} ${Math.abs(perWeek).toFixed(2)} kg。`;
  },
  "goals.fast": "這個速度偏快，建議把日期往後延。",
  "goals.isSuggested": "建議值",
  "goals.suggested": (value, unit) => `建議 ${amount(value, unit)}`,
  "goals.reset": "改回建議",
  "goals.balance": (sum, gap) =>
    `你設的蛋白質、脂肪、碳水加起來約 ${amount(sum, "kcal")}，和熱量目標差 ${amount(gap, "kcal")}。`,
  "goals.next": "下一步：連接 Claude",
  "goals.save": "儲存目標",
  "goals.saved": "目標已更新，從今天開始使用",
  "goals.medical":
    "這是一般估算，不能取代醫療建議。懷孕、有慢性病或飲食失調時，請先問過醫師或營養師。",

  "connect.title": "連接你的 Claude",
  "connect.lead": "做一次就好，大約 2 分鐘。接好後，只要傳照片就會記錄。",
  "connect.key": "產生你的金鑰",
  "connect.keyText": "金鑰就像密碼，只會顯示這一次。",
  "connect.makeKey": "產生金鑰",
  "connect.sampleKey": "mt_這是範例_不是真的金鑰",
  "connect.copy": "複製",
  "connect.copied": "已複製",
  "connect.copyFailed": "無法自動複製，請長按文字複製",
  "connect.add": "在 Claude 新增連接器",
  "connect.open": "打開 ",
  "connect.link": "Claude 連接器頁面",
  "connect.openRest": "，按 Add，再按 Add custom connector，貼上這個網址：",
  "connect.auth": "登入方式選 API key，傳送方式選 Authorization: Bearer，再貼上金鑰。",
  "connect.habit": "告訴 Claude 你的習慣",
  "connect.habitText": "以後我只傳食物照片、沒說別的，就直接用 Meal Tracker 記錄，不用先問我。",
  "connect.try": "傳一張餐點照片試試",
  "connect.waiting": "收到第一筆紀錄後，這裡會自動變成完成。",
  "connect.received": "收到了：雞腿便當，約 640 kcal。連接完成。",
  "connect.simulate": "模擬收到第一餐",
  "connect.finish": "看今天的儀表板",
  "keys.title": "使用中的金鑰",
  "keys.text": "手機或帳號有疑慮時，停用舊的再產生一把新的。",
  "keys.name": "我的 Claude",
  "keys.used": "最後使用：今天 12:35",
  "keys.disable": "停用",

  "nutrient.kcal": "熱量",
  "nutrient.protein": "蛋白質",
  "nutrient.carb": "碳水",
  "nutrient.fat": "脂肪",
  "foods.protein": "豆魚蛋肉、乳品",
  "foods.carb": "飯麵、地瓜、水果",
  "foods.fat": "堅果、酪梨、蛋",

  "today.title": "今天",
  "today.headline": (left) =>
    left > 0
      ? `今天還缺 ${amount(left, "kcal")}`
      : left < 0
        ? `今天超過 ${amount(-left, "kcal")}`
        : "今天剛好達標",
  "today.left": (left) =>
    left > 0 ? `還缺 ${amount(left, "g")}` : left < 0 ? `超過 ${amount(-left, "g")}` : "剛好達標",
  "today.eaten": "已吃 kcal",
  "today.of": (target) => `目標 ${number(target)}`,
  "today.advice": (items) =>
    `可以補充：${items.map(({ name, foods }) => `${name}（${foods}）`).join("、")}。`,
  "today.enough": "三大營養素都差不多達標了。",
  "today.none": "今天還沒有紀錄。傳一張餐點照片給 Claude 就會出現在這裡。",
  "today.loading": "正在讀取今天的紀錄",
  "today.loadingText": "通常幾秒內就好。",
  "today.error": "現在連不上",
  "today.errorText": "你的紀錄都還在。請檢查網路，再試一次。",
  "today.retry": "再試一次",
  "meals.title": "今天吃了什麼",
  "meals.none": "還沒有紀錄",
  "meals.edit": "要修改或刪除，直接跟 Claude 說，例如「剛剛那餐飯只吃一半」。",
  "week.title": "最近 7 天",
  "week.choose": "選擇要看的項目",
  "week.target": (value, unit) => `目標 ${amount(value, unit)}`,
  "week.note": (day, value, gap, unit) => {
    if (!value) return `${day}：沒有紀錄`;
    const compared =
      gap > 0
        ? `比目標少 ${amount(gap, unit)}`
        : gap < 0
          ? `比目標多 ${amount(-gap, unit)}`
          : "剛好達標";
    return `${day}：${amount(value, unit)}，${compared}`;
  },
  "weight.title": "體重",
  "weight.trend": "體重趨勢",
  "weight.goal": (kg) => `目標 ${kg}`,
  "weight.note": (kg, gap) =>
    `本週平均 ${kg} kg，離目標還有 ${gap} kg。點是每次量的體重，線是每週平均。`,
  "weight.none": "還沒有體重紀錄。早上量完後，跟 Claude 說「今天體重 58.2」就會記下來。",
  "weight.table": "看每週平均",
  "weight.week": "週",
  "weight.average": "平均體重",
  "weight.ago3": "3 週前",
  "weight.ago2": "2 週前",
  "weight.ago1": "上週",
  "weight.ago0": "本週",
  "review.title": "本週建議",
  "review.none": "累積 3 週的體重和飲食紀錄後，這裡會出現建議。",
  "review.steady": (perWeek, kcal) =>
    `體重每週約增加 ${perWeek} kg，速度剛好。熱量維持 ${amount(kcal, "kcal")} 就可以。`,
  "review.adjust":
    "這兩週體重幾乎沒有增加，而你平均都有吃到目標。建議每天多吃 150 kcal，要不要改由你決定。",
  "review.accept": (kcal) => `改成每天 ${amount(kcal, "kcal")}`,
  "review.keep": "先維持不變",
  "review.accepted": "目標已更新",
  "review.kept": "維持原本的目標",

  "problem.height": "請填 120 到 230 之間的身高。",
  "problem.weight": "請填 30 到 250 之間的體重。",
  "problem.birth": "請填西元出生年，例如 1995。",
  "problem.age": "目前只開放給滿 18 歲的人使用。",
  "problem.sex": "請選擇生理性別，計算時會用到。",
  "problem.activity": "請選擇平常的活動量。",
  "problem.goalWeight": "請填 30 到 250 之間的目標體重。",
  "problem.underweight": ({ goal, lowest }) =>
    `以你的身高，${goal} kg 過輕。目標請至少設 ${lowest} kg。`,
  "problem.tooSoon": "達成日期請至少設在兩週後。",
  "problem.zero": "每一項攝取目標都要大於 0。",
  "problem.lowKcal": ({ kcal, resting }) =>
    `每天 ${amount(kcal, "kcal")} 低於你的基礎代謝 ${amount(resting, "kcal")}。請提高熱量，或把日期往後延。`,
};

const en = {
  title: "Meal Tracker preview",
  locale: "en-US",
  weekday: "short",

  "preview.note": "Preview with sample data",
  "preview.restart": "Start over",
  "preview.state": "Dashboard state",
  "preview.ready": "Normal",
  "preview.empty": "No records yet",
  "preview.adjust": "Change suggested",
  "preview.over": "Over target",
  "preview.loading": "Loading",
  "preview.error": "Connection failed",
  "preview.soon": "This does nothing in the preview",

  "nav.label": "Main menu",
  "nav.language": "Language",
  "nav.today": "Today",
  "nav.body": "Body",
  "nav.goals": "Goals",
  "nav.connect": "Connect",

  "login.title": "Send a photo of your meal and see what today still needs",
  "login.lead":
    "Send the photo to your own Claude. It estimates calories and nutrients, saves the meal, and replies with your progress for the day.",
  "login.google": "Sign in with Google",
  "login.invite": "By invitation only. You must be 18 or older.",
  "login.sample": "Example",
  "data.title": "What we store",
  "data.kept": "Stored",
  "data.keptText": "Your body details, goals, meal estimates and weight",
  "data.not": "Not stored",
  "data.notText": "Meal photos, email address, name",
  "data.who": "Who can see it",
  "data.whoText": "Only you. Other users cannot",
  "data.leave": "If you leave",
  "data.leaveText": "Export or delete everything at any time",

  "step.1": "Step 1 of 3",
  "step.2": "Step 2 of 3",
  "step.3": "Step 3 of 3",

  "body.title": "About you now",
  "body.lead": "Used to estimate how much energy you need in a day. You can change it later.",
  "body.height": "Height",
  "body.weight": "Current weight",
  "body.weightHint": "Weigh yourself in the morning, after the bathroom and before eating.",
  "body.birth": "Year of birth",
  "body.sex": "Sex",
  "body.female": "Female",
  "body.male": "Male",
  "body.sexHint": "The formula for resting energy differs. It is only used for the calculation.",
  "body.activity": "Usual activity, not counting exercise",
  "body.sitting": "Mostly sitting",
  "body.sittingText": "Classes, office work",
  "body.moving": "Often on my feet",
  "body.movingText": "Retail, teaching, nursing",
  "body.physical": "Physical work",
  "body.physicalText": "Moving, building, farming",
  "body.sessions": "Workouts per week",
  "body.times": (n) => (n ? String(n) : "None"),
  "body.next": "Next: set your goals",
  "body.save": "Save",
  "body.saved": "Saved. Your suggested targets are updated",
  "account.title": "My data",
  "account.export": "Export everything",
  "account.signOut": "Sign out",
  "account.delete": "Delete account and data",

  "goals.title": "Your goals",
  "goals.weight": "Goal weight",
  "goals.date": "Target date",
  "goals.daily": "Daily targets",
  "goals.dailyText": "Suggested from your details. You can change any of them.",
  "goals.howTitle": "How these are calculated",
  "goals.how": (resting, daily) =>
    `You burn about ${amount(resting, "kcal")} a day at rest, and about ${amount(daily, "kcal")} with activity and exercise. That is then adjusted for your goal weight. Protein is based on your weight, fat is about a quarter of the calories, and carbs are the rest.`,
  "goals.hold": "Keep your current weight.",
  "goals.pace": (weeks, change, perWeek) =>
    `${change > 0 ? "Gain" : "Lose"} ${Math.abs(change).toFixed(1)} kg in ${weeks} weeks, about ${Math.abs(perWeek).toFixed(2)} kg a week.`,
  "goals.fast": " This is quite fast. A later date would be easier to keep up.",
  "goals.isSuggested": "Suggested",
  "goals.suggested": (value, unit) => `Suggested: ${amount(value, unit)}`,
  "goals.reset": "Use suggested",
  "goals.balance": (sum, gap) =>
    `Your protein, fat and carbs add up to about ${amount(sum, "kcal")}, which is ${amount(gap, "kcal")} away from your calorie target.`,
  "goals.next": "Next: connect Claude",
  "goals.save": "Save goals",
  "goals.saved": "Goals updated, starting today",
  "goals.medical":
    "These are general estimates, not medical advice. If you are pregnant or have a long-term illness or an eating disorder, ask a doctor or dietitian first.",

  "connect.title": "Connect your Claude",
  "connect.lead": "You do this once, and it takes about 2 minutes. After that, just send photos.",
  "connect.key": "Create your key",
  "connect.keyText": "A key works like a password. It is shown only once.",
  "connect.makeKey": "Create key",
  "connect.sampleKey": "mt_example_not_a_real_key",
  "connect.copy": "Copy",
  "connect.copied": "Copied",
  "connect.copyFailed": "Could not copy. Press and hold the text to copy it",
  "connect.add": "Add a connector in Claude",
  "connect.open": "Open the ",
  "connect.link": "Claude connectors page",
  "connect.openRest": ", choose Add, then Add custom connector, and paste this address:",
  "connect.auth": "For sign-in choose API key, sent as Authorization: Bearer, then paste your key.",
  "connect.habit": "Tell Claude how you log",
  "connect.habitText":
    "When I send only a food photo and say nothing else, log it with Meal Tracker right away without asking me first.",
  "connect.try": "Send a meal photo to try it",
  "connect.waiting": "This turns to done when your first meal arrives.",
  "connect.received": "Received: chicken leg lunch box, about 640 kcal. You are connected.",
  "connect.simulate": "Simulate the first meal",
  "connect.finish": "See today's dashboard",
  "keys.title": "Active keys",
  "keys.text":
    "If you are worried about a phone or account, disable the old key and create a new one.",
  "keys.name": "My Claude",
  "keys.used": "Last used: today 12:35",
  "keys.disable": "Disable",

  "nutrient.kcal": "Calories",
  "nutrient.protein": "Protein",
  "nutrient.carb": "Carbs",
  "nutrient.fat": "Fat",
  "foods.protein": "beans, fish, eggs, meat, dairy",
  "foods.carb": "rice, noodles, sweet potato, fruit",
  "foods.fat": "nuts, avocado, eggs",

  "today.title": "Today",
  "today.headline": (left) =>
    left > 0
      ? `${amount(left, "kcal")} to go today`
      : left < 0
        ? `${amount(-left, "kcal")} over today`
        : "Right on target today",
  "today.left": (left) =>
    left > 0 ? `${amount(left, "g")} to go` : left < 0 ? `${amount(-left, "g")} over` : "On target",
  "today.eaten": "kcal eaten",
  "today.of": (target) => `of ${number(target)}`,
  "today.advice": (items) =>
    `Foods that would help: ${items.map(({ name, foods }) => `${name.toLowerCase()} (${foods})`).join(" and ")}.`,
  "today.enough": "Protein, carbs and fat are all close to target.",
  "today.none": "Nothing logged yet today. Send Claude a meal photo and it will show up here.",
  "today.loading": "Loading today's records",
  "today.loadingText": "This usually takes a few seconds.",
  "today.error": "Can't connect right now",
  "today.errorText": "Your records are safe. Check your connection and try again.",
  "today.retry": "Try again",
  "meals.title": "What you ate today",
  "meals.none": "Nothing logged yet",
  "meals.edit":
    "To change or delete a meal, tell Claude, for example “I only ate half the rice in that last meal.”",
  "week.title": "Last 7 days",
  "week.choose": "Choose what to show",
  "week.target": (value, unit) => `Target ${amount(value, unit)}`,
  "week.note": (day, value, gap, unit) => {
    if (!value) return `${day}: nothing logged`;
    const compared =
      gap > 0
        ? `${amount(gap, unit)} under target`
        : gap < 0
          ? `${amount(-gap, unit)} over target`
          : "on target";
    return `${day}: ${amount(value, unit)}, ${compared}`;
  },
  "weight.title": "Weight",
  "weight.trend": "Weight trend",
  "weight.goal": (kg) => `Goal ${kg}`,
  "weight.note": (kg, gap) =>
    `This week's average is ${kg} kg, ${gap} kg from your goal. Dots are single weigh-ins and the line is the weekly average.`,
  "weight.none":
    "No weight records yet. After weighing yourself in the morning, tell Claude “I weigh 58.2 today.”",
  "weight.table": "See weekly averages",
  "weight.week": "Week",
  "weight.average": "Average weight",
  "weight.ago3": "3 weeks ago",
  "weight.ago2": "2 weeks ago",
  "weight.ago1": "Last week",
  "weight.ago0": "This week",
  "review.title": "This week's suggestion",
  "review.none": "A suggestion will appear here after 3 weeks of weight and meal records.",
  "review.steady": (perWeek, kcal) =>
    `You are gaining about ${perWeek} kg a week, which is on pace. Stay at ${amount(kcal, "kcal")}.`,
  "review.adjust":
    "Your weight has barely changed in two weeks, though you have been meeting your target. We suggest eating 150 kcal more a day. The choice is yours.",
  "review.accept": (kcal) => `Change to ${amount(kcal, "kcal")} a day`,
  "review.keep": "Keep it as is",
  "review.accepted": "Target updated",
  "review.kept": "Target unchanged",

  "problem.height": "Enter a height between 120 and 230 cm.",
  "problem.weight": "Enter a weight between 30 and 250 kg.",
  "problem.birth": "Enter your year of birth, for example 1995.",
  "problem.age": "This service is only open to people aged 18 or older.",
  "problem.sex": "Choose your sex. The calculation needs it.",
  "problem.activity": "Choose your usual activity level.",
  "problem.goalWeight": "Enter a goal weight between 30 and 250 kg.",
  "problem.underweight": ({ goal, lowest }) =>
    `${goal} kg is underweight for your height. Set a goal of at least ${lowest} kg.`,
  "problem.tooSoon": "Choose a target date at least two weeks from now.",
  "problem.zero": "Every daily target must be above 0.",
  "problem.lowKcal": ({ kcal, resting }) =>
    `${amount(kcal, "kcal")} a day is below your resting energy of ${amount(resting, "kcal")}. Raise the calories or choose a later date.`,
};

export const TEXT = { zh, en };
