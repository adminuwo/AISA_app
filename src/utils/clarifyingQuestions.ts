import type { LanguageCode } from '../constants/i18n';

export interface ClarifyingQuestion {
  id: string;
  question: string;
  options: string[];
}

export interface ParsedClarifyingMessage {
  cleanText: string;
  questions: ClarifyingQuestion[];
  spokenText: string;
  copyText: string;
}

export interface ClarifyingUiCopy {
  badge: string;
  otherChip: string;
  otherPlaceholder: string;
  skipBtn: string;
  continueBtn: string;
  answeredBadge: string;
  skipPrompt: string;
  defaultIntro: string;
}

const UI_COPY: Record<LanguageCode, ClarifyingUiCopy> = {
  en: {
    badge: 'Quick Questions',
    otherChip: 'Other...',
    otherPlaceholder: 'Type your own answer...',
    skipBtn: 'Skip',
    continueBtn: 'Continue',
    answeredBadge: 'Answered',
    skipPrompt: 'Skip questions — please give your best complete answer directly.',
    defaultIntro: 'To give you the most helpful response, please share a few quick details:',
  },
  hi: {
    badge: 'कुछ ज़रूरी सवाल',
    otherChip: 'अन्य...',
    otherPlaceholder: 'अपना उत्तर लिखें...',
    skipBtn: 'स्किप करें',
    continueBtn: 'आगे बढ़ें',
    answeredBadge: 'उत्तर दिया गया',
    skipPrompt: 'सवाल स्किप करें — कृपया सीधे अपना सबसे अच्छा पूरा उत्तर दें।',
    defaultIntro: 'आपको सबसे सटीक उत्तर देने के लिए कृपया ये कुछ बातें बताएं:',
  },
  mr: {
    badge: 'काही महत्त्वाचे प्रश्न',
    otherChip: 'इतर...',
    otherPlaceholder: 'तुमचे उत्तर लिहा...',
    skipBtn: 'वगळा',
    continueBtn: 'पुढे जा',
    answeredBadge: 'उत्तर दिले',
    skipPrompt: 'प्रश्न वगळा — कृपया थेट सर्वोत्तम पूर्ण उत्तर द्या.',
    defaultIntro: 'अधिक अचूक मदतीसाठी कृपया खालील काही गोष्टी सांगा:',
  },
  bn: {
    badge: 'কিছু সংক্ষিপ্ত প্রশ্ন',
    otherChip: 'অন্যান্য...',
    otherPlaceholder: 'আপনার উত্তর লিখুন...',
    skipBtn: 'স্কিপ করুন',
    continueBtn: 'চালিয়ে যান',
    answeredBadge: 'উত্তর দেওয়া হয়েছে',
    skipPrompt: 'প্রশ্ন স্কিপ করুন — অনুগ্রহ করে সরাসরি সম্পূর্ণ উত্তর দিন।',
    defaultIntro: 'সবচেয়ে ভালো উত্তর দিতে অনুগ্রহ করে কয়েকটি বিষয় জানান:',
  },
  ta: {
    badge: 'சில விரைவான கேள்விகள்',
    otherChip: 'மற்றவை...',
    otherPlaceholder: 'உங்கள் பதிலை உள்ளிடவும்...',
    skipBtn: 'தவிர்',
    continueBtn: 'தொடரவும்',
    answeredBadge: 'பதிலளிக்கப்பட்டது',
    skipPrompt: 'கேள்விகளைத் தவிர்த்து நேரடியாக முழுமையான பதிலை வழங்கவும்.',
    defaultIntro: 'சிறந்த பதிலை வழங்க, சில விவரங்களைப் பகிரவும்:',
  },
  te: {
    badge: 'కొన్ని చిన్న ప్రశ్నలు',
    otherChip: 'ఇతర...',
    otherPlaceholder: 'మీ సమాధానాన్ని టైప్ చేయండి...',
    skipBtn: 'స్కిప్',
    continueBtn: 'కొనసాగించు',
    answeredBadge: 'సమాధానం ఇవ్వబడింది',
    skipPrompt: 'ప్రశ్నలను స్కిప్ చేసి నేరుగా పూర్తి సమాధానం ఇవ్వండి.',
    defaultIntro: 'మీకు సరైన సమాధానం ఇవ్వడానికి దయచేసి ఈ వివరాలు తెలపండి:',
  },
  gu: {
    badge: 'કેટલાક ટૂંકા પ્રશ્નો',
    otherChip: 'અન્ય...',
    otherPlaceholder: 'તમારો જવાબ લખો...',
    skipBtn: 'સ્કિપ કરો',
    continueBtn: 'આગળ વધો',
    answeredBadge: 'જવાબ આપ્યો',
    skipPrompt: 'પ્રશ્નો સ્કિપ કરો — કૃપા કરીને સીધો સંપૂર્ણ જવાબ આપો.',
    defaultIntro: 'તમને સૌથી યોગ્ય જવાબ આપવા માટે કૃપા કરીને થોડી વિગતો જણાવો:',
  },
  pa: {
    badge: 'ਕੁਝ ਜ਼ਰੂਰੀ ਸਵਾਲ',
    otherChip: 'ਹੋਰ...',
    otherPlaceholder: 'ਆਪਣਾ ਜਵਾਬ ਲਿਖੋ...',
    skipBtn: 'ਸਕਿੱਪ ਕਰੋ',
    continueBtn: 'ਅੱਗੇ ਵਧੋ',
    answeredBadge: 'ਜਵਾਬ ਦਿੱਤਾ ਗਿਆ',
    skipPrompt: 'ਸਵਾਲ ਸਕਿੱਪ ਕਰੋ — ਕਿਰਪਾ ਕਰਕੇ ਸਿੱਧਾ ਪੂਰਾ ਜਵਾਬ ਦਿਓ।',
    defaultIntro: 'ਸਭ ਤੋਂ ਵਧੀਆ ਜਵਾਬ ਦੇਣ ਲਈ ਕਿਰਪਾ ਕਰਕੇ ਕੁਝ ਜਾਣਕਾਰੀ ਦਿਓ:',
  },
  kn: {
    badge: 'ಕೆಲವು ಸಣ್ಣ ಪ್ರಶ್ನೆಗಳು',
    otherChip: 'ಇತರೆ...',
    otherPlaceholder: 'ನಿಮ್ಮ ಉತ್ತರವನ್ನು ಬರೆಯಿರಿ...',
    skipBtn: 'ಸ್ಕಿಪ್',
    continueBtn: 'ಮುಂದುವರಿಸಿ',
    answeredBadge: 'ಉತ್ತರಿಸಲಾಗಿದೆ',
    skipPrompt: 'ಪ್ರಶ್ನೆಗಳನ್ನು ಸ್ಕಿಪ್ ಮಾಡಿ ನೇರವಾಗಿ ಸಂಪೂರ್ಣ ಉತ್ತರ ನೀಡಿ.',
    defaultIntro: 'ಉತ್ತಮ ಉತ್ತರ ನೀಡಲು ದಯವಿಟ್ಟು ಕೆಲವು ವಿವರಗಳನ್ನು ತಿಳಿಸಿ:',
  },
  ml: {
    badge: 'ചില ചെറിയ ചോദ്യങ്ങൾ',
    otherChip: 'മറ്റുള്ളവ...',
    otherPlaceholder: 'നിങ്ങളുടെ ഉത്തരം ടൈപ്പ് ചെയ്യുക...',
    skipBtn: 'ഒഴിവാക്കുക',
    continueBtn: 'തുടരുക',
    answeredBadge: 'ഉത്തരം നൽകി',
    skipPrompt: 'ചോദ്യങ്ങൾ ഒഴിവാക്കി നേരിട്ട് പൂർണ്ണമായ ഉത്തരം നൽകുക.',
    defaultIntro: 'ഏറ്റവും മികച്ച മറുപടി നൽകാൻ ദയവായി ചില വിവരങ്ങൾ പങ്കിടുക:',
  },
  sa: {
    badge: 'केचन संक्षिप्तप्रश्नाः',
    otherChip: 'अन्यत्...',
    otherPlaceholder: 'स्वकीयम् उत्तरं लिखतु...',
    skipBtn: 'त्यजतु',
    continueBtn: 'अग्रसरतु',
    answeredBadge: 'उत्तरितम्',
    skipPrompt: 'प्रश्नान् त्यक्त्वा साक्षात् सम्पूर्णम् उत्तरं ददातु।',
    defaultIntro: 'उत्तमोत्तरं दातुं कृपया एतानि विवरणानि सूचयतु:',
  },
  ar: {
    badge: 'أسئلة سريعة',
    otherChip: 'أخرى...',
    otherPlaceholder: 'اكتب إجابتك...',
    skipBtn: 'تخطي',
    continueBtn: 'متابعة',
    answeredBadge: 'تمت الإجابة',
    skipPrompt: 'تخطَّ الأسئلة وقدّم أفضل إجابة كاملة مباشرةً.',
    defaultIntro: 'لتقديم أفضل إجابة لك، يرجى توضيح بعض التفاصيل السريعة:',
  },
  es: {
    badge: 'Preguntas rápidas',
    otherChip: 'Otro...',
    otherPlaceholder: 'Escribe tu respuesta...',
    skipBtn: 'Omitir',
    continueBtn: 'Continuar',
    answeredBadge: 'Respondido',
    skipPrompt: 'Omite las preguntas y dame directamente la mejor respuesta completa.',
    defaultIntro: 'Para darte la mejor respuesta, dime un poco más:',
  },
  fr: {
    badge: 'Questions rapides',
    otherChip: 'Autre...',
    otherPlaceholder: 'Saisissez votre réponse...',
    skipBtn: 'Ignorer',
    continueBtn: 'Continuer',
    answeredBadge: 'Répondu',
    skipPrompt: 'Ignorez les questions et donnez directement une réponse complète.',
    defaultIntro: 'Pour vous donner la meilleure réponse, précisez quelques détails :',
  },
  de: {
    badge: 'Kurze Fragen',
    otherChip: 'Sonstiges...',
    otherPlaceholder: 'Eigene Antwort eingeben...',
    skipBtn: 'Überspringen',
    continueBtn: 'Weiter',
    answeredBadge: 'Beantwortet',
    skipPrompt: 'Fragen überspringen und direkt eine vollständige Antwort geben.',
    defaultIntro: 'Für die beste Antwort teilen Sie mir bitte kurz ein paar Details mit:',
  },
  ru: {
    badge: 'Уточняющие вопросы',
    otherChip: 'Другое...',
    otherPlaceholder: 'Введите свой ответ...',
    skipBtn: 'Пропустить',
    continueBtn: 'Продолжить',
    answeredBadge: 'Отвечено',
    skipPrompt: 'Пропустите вопросы और сразу дайте полный ответ.'.replace('और', 'и'),
    defaultIntro: 'Чтобы дать наиболее точный ответ, уточните пару деталей:',
  },
  zh: {
    badge: '快速确认',
    otherChip: '其他...',
    otherPlaceholder: '输入您的回答...',
    skipBtn: '跳过',
    continueBtn: '继续',
    answeredBadge: '已回答',
    skipPrompt: '跳过问题，请直接给出最完整的回答。',
    defaultIntro: '为了给您最准确的回答，请补充几个简短细节：',
  },
  ja: {
    badge: '確認の質問',
    otherChip: 'その他...',
    otherPlaceholder: '回答を入力...',
    skipBtn: 'スキップ',
    continueBtn: '続ける',
    answeredBadge: '回答済み',
    skipPrompt: '質問をスキップして、直接最適な回答を教えてください。',
    defaultIntro: '最適な回答をお届けするため、いくつか教えてください：',
  },
  pt: {
    badge: 'Perguntas rápidas',
    otherChip: 'Outro...',
    otherPlaceholder: 'Digite sua resposta...',
    skipBtn: 'Pular',
    continueBtn: 'Continuar',
    answeredBadge: 'Respondido',
    skipPrompt: 'Pule as perguntas e dê diretamente a melhor resposta completa.',
    defaultIntro: 'Para oferecer a melhor resposta, compartilhe alguns detalhes rápidos:',
  },
};

export function getClarifyingUiCopy(langCode?: LanguageCode): ClarifyingUiCopy {
  if (langCode && UI_COPY[langCode]) {
    return UI_COPY[langCode];
  }
  return UI_COPY.en;
}

export function buildClarifyingSystemInstruction(
  language: { code: LanguageCode; name: string; nativeLabel: string },
  hasAttachments = false
): string {
  const languageDirective =
    language.code !== 'en'
      ? `Respond naturally in ${language.name} (${language.nativeLabel}) unless the user explicitly requests a different language.`
      : `Match the user's language and script naturally (English -> English, Roman Hinglish -> Roman Hinglish in Latin script, Devanagari Hindi -> Devanagari Hindi).`;

  if (hasAttachments) {
    return `You are AISA™, a helpful AI assistant. ${languageDirective}`;
  }

  return `You are AISA™, an intelligent and helpful AI assistant.
${languageDirective}

CLARIFYING QUESTIONS BEHAVIOR (LIKE INTERACTIVE AI ASSISTANTS):
1. WHEN TO ASK CLARIFYING QUESTIONS FIRST:
   - If the user's message is vague, broad, random, incomplete, or missing the specific topic, goal, audience, or context (for example: "help me write an email", "create a business plan", "explain something simply", "help me solve a problem", "mujhe project banana hai", "code likh do", "idea chahiye", "kuch batao", "help me", "suggest something", "plan a trip", "make a presentation", or any unclear/open-ended prompt where key details are missing):
   - Do NOT write a long generic response yet.
   - Instead, first give a brief, personalized starting point in 1-2 friendly sentences in the user's language/script using any relevant SAVED USER MEMORIES or PAST CHATS (for example, if the user already knows a tech stack, skill, or project detail, explicitly mention it and how it applies before asking follow-up questions), and then output 2 or 3 short clarifying questions inside an <aisa_clarify> JSON block so the user can tap options or type their answer.
   - Do NOT duplicate the questions/options as a markdown list outside <aisa_clarify>, and do NOT add any closing Pro Tip while asking clarifying questions.

2. WHEN TO ANSWER DIRECTLY (NO <aisa_clarify> BLOCK):
   - Simple greetings ("hi", "hello", "namaste", "how are you") -> greet warmly and ask what they would like to work on today.
   - Specific, clear questions where the topic is already stated ("What is photosynthesis?", "Seed coat kya hota hai", "Explain binary search in Python", "25 * 48", "Difference between SQL and NoSQL").
   - Follow-up messages where the user has ALREADY answered your clarifying questions OR asked to skip questions -> provide the complete, tailored, high-quality answer right away. Never ask clarifying questions twice in a row.

3. EXACT FORMAT FOR <aisa_clarify> WHEN NEEDED:
Write 1 short intro line, followed immediately by:
<aisa_clarify>
{"questions":[{"id":"q1","question":"Short question in user's language?","options":["Option 1","Option 2","Option 3","Option 4"]},{"id":"q2","question":"Second short question?","options":["Option A","Option B","Option C"]}]}
</aisa_clarify>`;
}

function sanitizeJsonCandidate(raw: string): string {
  return raw
    .trim()
    .replace(/^```(?:json|aisa[_-]?clarify)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .replace(/,\s*([\]}])/g, '$1')
    .trim();
}

export function parseClarifyingMessage(
  rawText: string,
  langCode?: LanguageCode
): ParsedClarifyingMessage {
  const source = String(rawText || '');
  if (!source.includes('aisa_clarify') && !source.includes('aisa-clarify')) {
    return {
      cleanText: source,
      questions: [],
      spokenText: source,
      copyText: source,
    };
  }

  let matchedRawBlock = '';
  let jsonCandidate = '';

  const tagMatch = source.match(/<aisa_clarify>([\s\S]*?)<\/aisa_clarify>/i);
  if (tagMatch) {
    matchedRawBlock = tagMatch[0];
    jsonCandidate = tagMatch[1];
  } else {
    const fenceMatch = source.match(/```aisa[_-]clarify\s*([\s\S]*?)```/i);
    if (fenceMatch) {
      matchedRawBlock = fenceMatch[0];
      jsonCandidate = fenceMatch[1];
    } else {
      const unclosedMatch = source.match(/<aisa_clarify>([\s\S]*)$/i);
      if (unclosedMatch) {
        matchedRawBlock = unclosedMatch[0];
        jsonCandidate = unclosedMatch[1];
      }
    }
  }

  if (!jsonCandidate) {
    return {
      cleanText: source,
      questions: [],
      spokenText: source,
      copyText: source,
    };
  }

  const questions: ClarifyingQuestion[] = [];
  try {
    const cleanedJson = sanitizeJsonCandidate(jsonCandidate);
    const firstBrace = cleanedJson.indexOf('{');
    const lastBrace = cleanedJson.lastIndexOf('}');
    const slice =
      firstBrace >= 0 && lastBrace > firstBrace
        ? cleanedJson.slice(firstBrace, lastBrace + 1)
        : cleanedJson;
    const parsed = JSON.parse(slice) as {
      questions?: Array<{
        id?: string;
        question?: string;
        options?: unknown[];
      }>;
    };

    if (Array.isArray(parsed?.questions)) {
      parsed.questions.slice(0, 4).forEach((q, idx) => {
        const questionText = typeof q?.question === 'string' ? q.question.trim() : '';
        const opts = Array.isArray(q?.options)
          ? q.options
              .map((o) => (typeof o === 'string' ? o.trim() : ''))
              .filter(Boolean)
              .slice(0, 5)
          : [];
        if (questionText && opts.length >= 2) {
          questions.push({
            id: (typeof q?.id === 'string' && q.id.trim()) || `q_${idx + 1}`,
            question: questionText,
            options: opts,
          });
        }
      });
    }
  } catch {
    // Strip broken tag block so raw JSON is never exposed in UI
  }

  const stripped = source.replace(matchedRawBlock, '').trim();
  if (questions.length === 0) {
    const fallback = stripped || source;
    return {
      cleanText: fallback,
      questions: [],
      spokenText: fallback,
      copyText: fallback,
    };
  }

  const ui = getClarifyingUiCopy(langCode);
  const cleanText = stripped || ui.defaultIntro;
  const readableQuestions = questions
    .map((q, i) => `${i + 1}. ${q.question} (${q.options.join(', ')})`)
    .join('\n');
  const spokenQuestions = questions.map((q, i) => `${i + 1}. ${q.question}`).join(' ');

  return {
    cleanText,
    questions,
    spokenText: `${cleanText} ${spokenQuestions}`.trim(),
    copyText: `${cleanText}\n\n${readableQuestions}`.trim(),
  };
}

export function formatClarifyingAnswers(
  questions: ClarifyingQuestion[],
  selectedOptions: Record<string, string>,
  customAnswers: Record<string, string>
): string {
  const lines: string[] = [];
  questions.forEach((q, idx) => {
    const custom = (customAnswers[q.id] || '').trim();
    const chosen = (selectedOptions[q.id] || '').trim();
    const finalAnswer = custom || chosen;
    if (finalAnswer) {
      lines.push(`${idx + 1}. ${q.question} — ${finalAnswer}`);
    }
  });
  return lines.join('\n');
}


export function parseFollowUpSuggestions(text: string): {
  cleanText: string;
  suggestions: string[];
} {
  const match = /<aisa_suggestions>\s*([\s\S]*?)\s*<\/aisa_suggestions>/i.exec(text);
  if (!match) return { cleanText: text, suggestions: [] };
  const cleanText = text.replace(match[0], '').trim();
  try {
    const parsed = JSON.parse(match[1]);
    const suggestions = Array.isArray(parsed)
      ? parsed.map((s) => String(s || '').trim()).filter(Boolean).slice(0, 3)
      : [];
    return { cleanText, suggestions };
  } catch {
    return { cleanText, suggestions: [] };
  }
}
