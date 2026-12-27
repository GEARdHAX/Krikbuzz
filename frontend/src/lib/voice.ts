// Voice input and output for "Ask the match", using the browser's built-in speech support.
// Chrome and Edge support listening; most browsers support speaking.

// The TypeScript browser types do not include the speech API, so the parts used here are typed.
interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: { results: Array<Array<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
}

type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;

function getRecognitionConstructor(): SpeechRecognitionConstructor | null {
  const browserWindow = window as unknown as {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
  };
  // Chrome and Edge use the prefixed name, so check both.
  return browserWindow.SpeechRecognition ?? browserWindow.webkitSpeechRecognition ?? null;
}

export function voiceInputSupported(): boolean {
  return getRecognitionConstructor() !== null;
}

export function voiceOutputSupported(): boolean {
  return "speechSynthesis" in window;
}

// Listens for one spoken question. onText gets the words; onDone runs when listening stops,
// whether or not anything was heard.
export function listenForQuestion(onText: (text: string) => void, onDone: () => void): void {
  const Recognition = getRecognitionConstructor();
  if (!Recognition) {
    onDone();
    return;
  }

  const recognition = new Recognition();
  recognition.lang = "en-US";
  recognition.interimResults = false;
  recognition.maxAlternatives = 1;
  recognition.onresult = (event) => {
    const transcript = event.results[0][0].transcript;
    onText(transcript);
  };
  recognition.onerror = onDone;
  recognition.onend = onDone;
  recognition.start();
}

// Reads an answer aloud. Cancels anything already being read, so answers do not overlap.
export function speakText(text: string): void {
  if (!voiceOutputSupported()) {
    return;
  }
  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(new SpeechSynthesisUtterance(text));
}
