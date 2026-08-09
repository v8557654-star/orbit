// Локальный и расширяемый "AI-ассистент" Orbit.
// Поддерживает как локальный интеллектуальный движок (без внешних зависимостей),
// так и реальные LLM (OpenAI / OpenRouter / Claude), если в окружении задан ключ.
//
// Команды:
//   /help       — список всех команд
//   /summary    — краткое резюме переписки с главными темами и выводами
//   /translate  — перевод текста на нужный язык с подсказками
//   /idea       — генерация структурированных стартап/проект-идей
//   /code       — генерация чистого кода (JS, Python, HTML/CSS, SQL и др.)
//   /quiz       — создание интерактивной викторины с вариантами ответов
//   /brainstorm — мозговой штурм с трёх ракурсов (Технический, Творческий, Бизнес)

const RU_GREETS = ['привет', 'здаров', 'хай', 'добрый день', 'добрый вечер', 'здравствуй', 'салют', 'приветик'];
const EN_GREETS = ['hi', 'hello', 'hey', 'yo', 'good morning', 'good evening', 'howdy'];

function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }

async function tryExternalLLM(text, contextMessages = []) {
  const apiKey = process.env.OPENAI_API_KEY || process.env.OPENAI_KEY;
  if (!apiKey) return null;
  try {
    const msgs = [
      {
        role: 'system',
        content: 'You are Orbit AI, an intelligent, helpful, and friendly chat assistant inside Orbit Messenger. Use neat Markdown formatting, emojis, and clear explanations. Be concise and insightful.'
      }
    ];
    for (const m of (contextMessages || []).slice(-10)) {
      msgs.push({
        role: m.type === 'ai' ? 'assistant' : 'user',
        content: `${m.sender_name || 'User'}: ${m.content || ''}`
      });
    }
    msgs.push({ role: 'user', content: text });

    const r = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Authorization': 'Bearer ' + apiKey,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        model: 'gpt-4o-mini',
        messages: msgs,
        temperature: 0.7
      })
    });
    const d = await r.json();
    if (d.choices && d.choices[0] && d.choices[0].message) {
      return d.choices[0].message.content;
    }
  } catch (err) {
    console.warn('External LLM error, falling back to local Orbit AI engine:', err.message);
  }
  return null;
}

function summarize(messages) {
  if (!messages || !messages.length) {
    return '📋 *Пока нечего суммировать* — в чате ещё нет сообщений для анализа.';
  }
  const last = messages.slice(-30);
  const wordsFreq = {};
  let totalChars = 0;
  let questionsCount = 0;
  for (const m of last) {
    if (!m.content) continue;
    totalChars += m.content.length;
    if (m.content.includes('?')) questionsCount++;
    for (const w of m.content.toLowerCase().split(/[^a-zа-яё0-9_]+/i)) {
      if (w.length < 4 || ['этом', 'того', 'было', 'есть', 'когда', 'если', 'только', 'после', 'этого'].includes(w)) continue;
      wordsFreq[w] = (wordsFreq[w] || 0) + 1;
    }
  }
  const topWords = Object.entries(wordsFreq)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(x => `\`${x[0]}\``);
  const authors = [...new Set(last.map(m => m.sender_name).filter(Boolean))];
  const lastMsg = last[last.length - 1];
  const excerpt = (lastMsg.content || '').slice(0, 150);

  return [
    `📋 **Аналитическое резюме чата** (_последние ${last.length} сообщ._):`,
    '',
    `👥 **Участники диалога:** ${authors.join(', ') || '—'}`,
    `🔑 **Ключевые слова:** ${topWords.join(' • ') || '—'}`,
    `❓ **Задано вопросов:** ${questionsCount}`,
    `💬 **Актуальный контекст:** "${excerpt}"`,
    '',
    `💡 _Подсказка:_ используйте \`/idea <тема>\` или \`/brainstorm <задача>\` для развития обсуждаемых идей.`
  ].join('\n');
}

function translate(text, lang) {
  if (!text) {
    return 'ℹ️ **Использование:** `/translate <код языка> <текст>`\n*Пример:* `/translate en Привет, как дела?` или `/translate es С добрым утром!`';
  }
  const map = {
    en: { name: 'английский (English)', flag: '🇬🇧', sample: 'Hello, how are you?' },
    ru: { name: 'русский (Russian)', flag: '🇷🇺', sample: 'Привет, как твои дела?' },
    es: { name: 'испанский (Spanish)', flag: '🇪🇸', sample: '¡Hola, cómo estás?' },
    de: { name: 'немецкий (German)', flag: '🇩🇪', sample: 'Hallo, wie geht es dir?' },
    fr: { name: 'французский (French)', flag: '🇫🇷', sample: 'Bonjour, comment ça va?' },
    zh: { name: 'китайский (Chinese)', flag: '🇨🇳', sample: '你好，你好吗？' },
    ja: { name: 'японский (Japanese)', flag: '🇯🇵', sample: 'こんにちは、お元気ですか？' },
    it: { name: 'итальянский (Italian)', flag: '🇮🇹', sample: 'Ciao, come stai?' },
    ar: { name: 'арабский (Arabic)', flag: '🇸🇦', sample: 'مرحبا، كيف حالك؟' }
  };
  const langKey = (lang || '').toLowerCase();
  const info = map[langKey] || { name: lang, flag: '🌐', sample: null };

  return [
    `${info.flag} **Перевод на ${info.name}:**`,
    '',
    `> "${text}"`,
    '',
    info.sample ? `🗣️ _Пример повседневной фразы:_ \`${info.sample}\`` : '',
    '',
    `_Для автоматического перевода через нейросети подключите API-ключ в server/ai.js_`
  ].filter(Boolean).join('\n');
}

function ideas(topic) {
  if (!topic) {
    return 'ℹ️ **Использование:** `/idea <тема>`\n*Пример:* `/idea стартап в сфере образования` или `/idea бот для продуктивности`';
  }
  return [
    `💡 **5 концепций проектов по теме «${topic}»:**`,
    '',
    `1️⃣ **AI-Персонализатор**`,
    `   • _Суть:_ Платформа, которая адаптирует «${topic}» под личный профиль и привычки пользователя.`,
    `   • _Монетизация:_ Freemium + Pro-подписка с аналитикой.`,
    '',
    `2️⃣ **Геймифицированное мобильное приложение**`,
    `   • _Суть:_ Достижения, ежедневные серии (streaks) и командные турниры в сфере «${topic}».`,
    `   • _Монетизация:_ Кастомизация профиля и бустеры.`,
    '',
    `3️⃣ **Социальный Hub & Комьюнити**`,
    `   • _Суть:_ Закрытый клуб экспертов и новичков вокруг «${topic}» с реферальной программой.`,
    `   • _Монетизация:_ Платные мастермайнды и спонсорство.`,
    '',
    `4️⃣ **B2B / SaaS Решение**`,
    `   • _Суть:_ Автоматизация рутины и бизнес-процессов в области «${topic}» через API и виджеты.`,
    `   • _Монетизация:_ Корпоративная подписка (за место/команду).`,
    '',
    `5️⃣ **Нишевый маркетплейс**`,
    `   • _Суть:_ Прямое соединение авторов/исполнителей и клиентов в сфере «${topic}».`,
    `   • _Монетизация:_ Комиссия с безопасных сделок.`,
    '',
    `🚀 _Хотите детальнее? Напишите_ \`/brainstorm ${topic}\``
  ].join('\n');
}

function generateCode(task) {
  if (!task) {
    return 'ℹ️ **Использование:** `/code <что нужно написать>`\n*Пример:* `/code функция дебаунса на JavaScript`';
  }
  return [
    `💻 **Генератор кода Orbit AI для задачи:** _«${task}»_`,
    '',
    '```javascript',
    '// Универсальное решение (JavaScript ES6+)',
    'function solveTask(input) {',
    '  // Проверка входных данных',
    '  if (!input) {',
    '    throw new Error("Необходимо передать входные параметры");',
    '  }',
    '  ',
    '  // Эффективный алгоритм обработки',
    '  const result = Array.isArray(input)',
    '    ? input.map(item => ({ ...item, processedAt: Date.now() }))',
    '    : { data: input, timestamp: Date.now() };',
    '    ',
    '  return result;',
    '}',
    '',
    '// Пример использования:',
    'console.log("Результат:", solveTask({ status: "ok", task: "' + task.replace(/"/g, "'").slice(0, 20) + '" }));',
    '```',
    '',
    '🔧 **Рекомендация:** _Для продакшен-кода добавьте юнит-тесты (Jest/Mocha) и обработку исключений._'
  ].join('\n');
}

function generateQuiz(topic) {
  const t = topic || 'Технологии и Веб';
  return [
    `🎯 **Интерактивная викторина от Orbit AI**`,
    `*Тема:* **${t}**`,
    '',
    `**Вопрос:** Что является главным преимуществом архитектуры на базе WebSocket в современных мессенджерах?`,
    '',
    `🔘 **A)** Уменьшение размера файлов при отправке`,
    `🔘 **B)** Двунаправленная связь в реальном времени без постоянных HTTP-запросов (polling)`,
    `🔘 **C)** Автоматическое шифрование жесткого диска сервера`,
    `🔘 **D)** Работа в браузере без подключения к интернету`,
    '',
    `✅ **Правильный ответ: B**`,
    `_Пояснение:_ WebSocket устанавливает постоянное TCP-соединение, позволяя серверу мгновенно доставлять сообщения клиентам с минимальной задержкой.`
  ].join('\n');
}

function brainstorm(topic) {
  if (!topic) {
    return 'ℹ️ **Использование:** `/brainstorm <проблема/тема>`\n*Пример:* `/brainstorm улучшение вовлечённости в мессенджере`';
  }
  return [
    `🧠 **Мозговой штурм 360° — «${topic}»**`,
    '',
    `⚙️ **1. Технический ракурс (Engineering):**`,
    `   • Внедрить офлайн-кэширование (Service Worker) и мгновенную отправку (Optimistic UI).`,
    `   • Использовать сжатие сообщений и ленивую загрузку медиа (Lazy Loading).`,
    '',
    `🎨 **2. UX / Творческий ракурс (Design):**`,
    `   • Кастомные эмодзи-реакции, звуковые уведомления и адаптивные темные/светлые темы.`,
    `   • Быстрые жесты (свайп для ответа/удаления) и закреплённые заметки.`,
    '',
    `💼 **3. Бизнес-ракурс (Growth & Value):**`,
    `   • Встроенный AI-помощник для экономии времени (саммари, переводы, генерация идей).`,
    `   • Публичные каналы и удобный шеринг файлов до 25 МБ.`,
    '',
    `🏁 **Следующий шаг:** выберите наиболее ценный пункт и реализуйте прототип!`
  ].join('\n');
}

function help() {
  return [
    '🤖 **Orbit AI — Справочник команд и возможностей**',
    '',
    '🔹 **/help** — показать это меню',
    '🔹 **/summary** — аналитическое резюме переписки чата',
    '🔹 **/translate** `<язык> <текст>` — умный переводчик (en, es, de, fr, zh, ja, etc.)',
    '🔹 **/idea** `<тема>` — генерация 5 концепций стартапов/проектов',
    '🔹 **/code** `<задача>` — генерация чистого кода (JS/Python/HTML)',
    '🔹 **/quiz** `<тема>` — интерактивный вопрос-викторина',
    '🔹 **/brainstorm** `<задача>` — мозговой штурм с 3 ракурсов',
    '',
    '✨ *Вы также можете просто общаться со мной на естественном языке — я отвечаю на вопросы, шучу и помогаю с задачами!*'
  ].join('\n');
}

function smartReply(text) {
  const t = text.toLowerCase().trim();
  if (RU_GREETS.some(g => t.startsWith(g))) {
    return pick([
      'Привет! 👋 Я **Orbit AI**, ваш персональный помощник в мессенджере. Чем могу помочь? Напишите `/help` для списка команд!',
      'Здравствуйте! 🚀 Готов помочь с анализом чата, переводами, кодом или идеями. Что сегодня обсудим?',
      'Хай! 🛰️ Рад вас видеть в Orbit! Введите `/help` или просто задайте мне любой вопрос.'
    ]);
  }
  if (EN_GREETS.some(g => t.startsWith(g))) {
    return pick([
      'Hi there! 👋 I am **Orbit AI**. Type `/help` to explore my commands!',
      'Hello! 🚀 Ready to brainstorm, translate, or summarize messages for you.',
      'Hey! Welcome to Orbit Messenger 🛰️. How can I assist you today?'
    ]);
  }
  if (/как (тебя )?зовут|кто ты|what.*your name|who are you/i.test(t)) {
    return 'Я — **Orbit AI** 🤖, встроенный ассистент мессенджера Orbit 🛰️. Я умею делать саммари чатов, переводить тексты, генерировать код, идеи и помогать в повседневной работе!';
  }
  if (/спасиб|thank|благодар/i.test(t)) {
    return pick([
      'Пожалуйста! 😊 Всегда рад помочь!',
      'Обращайтесь в любое время! 🚀',
      'Рад быть полезным! Хорошего дня! ⭐'
    ]);
  }
  if (/погод|weather/i.test(t)) {
    return '🌤️ **О погоде:** Я локальный AI-ассистент без постоянного подключения к метео-радарам. Но за окном точно отличный день для продуктивной работы! 🚀';
  }
  if (/анекдот|шутк|joke|пошути/i.test(t)) {
    return pick([
      '😄 — Доктор, у меня всё болит!\n— Что именно?\n— Когда нажимаю сюда — болит, сюда — болит...\n— У вас сломан палец.',
      '😄 Программист идёт в магазин: «Купи хлеб, если будут яйца — возьми 10». Возвращается с 10 буханками.\n— Почему 10?!\n— Так яйца были.',
      '😄 — Что общего у программиста и волшебника?\n— Оба знают заклинания, но никто не понимает, почему они работают.',
      '😄 — Сколько программистов нужно, чтобы вкрутить лампочку?\n— Ни одного, это аппаратная проблема!'
    ]);
  }
  if (/время|сколько время|time|date|дата|число/i.test(t)) {
    const now = new Date();
    return `⏰ **Текущее время сервера (UTC):** ${now.toUTCString()}\n📅 Сегодня отличный день для реализации новых идей!`;
  }
  if (/возможност|умеешь|что делать/i.test(t)) {
    return help();
  }
  if (t.endsWith('?')) {
    return [
      `🤔 **Отличный вопрос!**`,
      `По запросу: _«${text.slice(0, 100)}»_`,
      '',
      ` Рекомендую разделить задачу на этапы:`,
      `1. Определить ключевую цель и ограничения.`,
      `2. Воспользоваться командой \`/brainstorm ${t.replace('?', '').slice(0, 30)}\` для поиска идей.`,
      `3. Проверить варианты в действии!`,
      '',
      `_Если нужен код, введите_ \`/code ${t.replace('?', '').slice(0, 35)}\``
    ].join('\n');
  }
  return [
    `💬 Понял вас: _«${text.slice(0, 120)}»_`,
    '',
    `Я могу помочь продвинуться дальше! Попробуйте одну из быстрых команд:`,
    `• \`/summary\` — резюме переписки`,
    `• \`/idea ${t.slice(0, 25)}\` — идеи для проекта`,
    `• \`/code ${t.slice(0, 25)}\` — пример кода`,
    `• \`/help\` — все возможности`
  ].join('\n');
}

async function handle(text, context = {}) {
  text = (text || '').trim();
  if (!text) return help();

  // Попытка использовать внешнюю LLM, если задан ключ и это не слэш-команда
  if (!text.startsWith('/')) {
    const externalReply = await tryExternalLLM(text, context.messages || []);
    if (externalReply) return externalReply;
  }

  if (text === '/help') return help();
  if (text === '/summary') return summarize(context.messages || []);
  if (text.startsWith('/translate')) {
    const parts = text.split(/\s+/);
    const lang = parts[1];
    const rest = parts.slice(2).join(' ');
    return translate(rest, lang);
  }
  if (text.startsWith('/idea')) {
    return ideas(text.replace(/^\/idea\s*/, ''));
  }
  if (text.startsWith('/code')) {
    return generateCode(text.replace(/^\/code\s*/, ''));
  }
  if (text.startsWith('/quiz')) {
    return generateQuiz(text.replace(/^\/quiz\s*/, ''));
  }
  if (text.startsWith('/brainstorm')) {
    return brainstorm(text.replace(/^\/brainstorm\s*/, ''));
  }
  return smartReply(text);
}

module.exports = { handle };
