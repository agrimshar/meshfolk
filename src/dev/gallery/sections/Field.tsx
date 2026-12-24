import { useState } from 'react';
import { View } from 'react-native';

import { Field } from '@/components';
import { cutAtWord, speechCopy, useSpeechInput, type SpeechInput, type SpeechPhase } from '@/lib/speech';

import { defineSection } from '../types';
import { Sample } from '../ui';

const noop = () => {};

/** A still SpeechInput for one state of the mic (no recognizer runs). */
function still(phase: SpeechPhase, transcript: string | null = null, blocked = false): SpeechInput {
  const busy = phase === 'starting' || phase === 'listening' || phase === 'stopping' || phase === 'tidying';
  return { available: phase !== 'off', phase, transcript, blocked, busy, toggle: noop, openSettings: noop, copy: speechCopy };
}

/** The tidy step without the server: waits 1.5 s, then cuts to 120 characters. */
const fakeTidy = (words: string) => new Promise<string>((resolve) => setTimeout(() => resolve(cutAtWord(words, 120)), 1500));

/** The real hook: the browser's recognizer on the web (tests replace it), none in Expo Go. */
function LiveSpeechSample() {
  const [text, setText] = useState('');
  const speech = useSpeechInput({ onResult: setText, tidy: fakeTidy });
  return (
    <Field
      value={text}
      onChangeText={setText}
      multiline
      rows={4}
      maxLength={120}
      showCount
      hint="One sentence is enough."
      accessibilityLabel="Live voice sample"
      speech={speech}
    />
  );
}

/** An error that comes and goes: announced, and read with the field. */
function ErrorSample() {
  const [text, setText] = useState('');
  return (
    <Field
      value={text}
      onChangeText={setText}
      accessibilityLabel="First name, required"
      placeholder="First name"
      error={text ? null : 'Add your first name.'}
      hint="What people call you."
    />
  );
}

function FieldSection() {
  const [name, setName] = useState('Priya');
  const [note, setNote] = useState('Agrim is sharp and easy to work with. Worth twenty minutes.');
  const [sentence, setSentence] = useState('Help with data pipelines, and honest feedback on hackathon projects.');
  const [tag, setTag] = useState('Airflow');
  const [ask, setAsk] = useState(
    'Hi Sam, I am looking for someone who knows fundraising. Would you introduce me to someone you know?',
  );
  return (
    <View style={{ gap: 20 }}>
      <Sample label="filled (First name)">
        <Field value={name} onChangeText={setName} accessibilityLabel="First name" autoCapitalize="words" />
      </Sample>
      <Sample label="draft, drafted (Vouch note)">
        <Field
          value={note}
          onChangeText={setNote}
          variant="draft"
          drafted
          multiline
          rows={2}
          accessibilityLabel="Your note to Priya, drafted for you. Edit or clear it."
        />
      </Sample>
      <Sample label="line, multiline with count (Edit sentence)">
        <Field
          value={sentence}
          onChangeText={setSentence}
          variant="line"
          multiline
          rows={3}
          maxLength={140}
          showCount
          accessibilityLabel="What can people come to you for"
        />
      </Sample>
      <Sample label="error: gone once there is a name, then the hint">
        <ErrorSample />
      </Sample>
      <Sample label="line (Add tag)">
        <Field value={tag} onChangeText={setTag} variant="line" accessibilityLabel="Tag" />
      </Sample>
      <Sample label="filled, mic idle (Onboarding sentence)">
        <Field
          value={sentence}
          onChangeText={setSentence}
          multiline
          rows={4}
          hint="One sentence is enough."
          accessibilityLabel="What can people come to you for"
          speech={still('idle')}
        />
      </Sample>
      <Sample label="filled, mic listening (words stream in)">
        <Field
          value=""
          onChangeText={noop}
          multiline
          rows={4}
          hint="One sentence is enough."
          accessibilityLabel="Listening sample"
          speech={still('listening', "I've raised two seed rounds and I'm good at pitch")}
        />
      </Sample>
      <Sample label="line, mic tidying (Edit sentence)">
        <Field
          value={sentence}
          onChangeText={noop}
          variant="line"
          multiline
          rows={3}
          maxLength={120}
          showCount
          hint="One sentence. Your tags follow it."
          accessibilityLabel="Tidying sample"
          speech={still('tidying', "I've raised two seed rounds and I'm good at pitch decks and talking to investors")}
        />
      </Sample>
      <Sample label="line, microphone access off (iOS, Android)">
        <Field
          value={sentence}
          onChangeText={noop}
          variant="line"
          multiline
          rows={3}
          maxLength={120}
          showCount
          hint="One sentence. Your tags follow it."
          accessibilityLabel="Blocked sample"
          speech={still('off', null, true)}
        />
      </Sample>
      <Sample label="live: useSpeechInput with a 1.5 s stand-in tidy">
        <LiveSpeechSample />
      </Sample>
      <Sample label="line, drafted (Ask message)">
        <Field
          value={ask}
          onChangeText={setAsk}
          variant="line"
          drafted
          multiline
          rows={4}
          accessibilityLabel="Your message to Sam, drafted for you. Edit anything."
        />
      </Sample>
    </View>
  );
}

export default defineSection({ title: 'Field', file: 'src/components/Field.tsx', status: 'built', order: 35, Component: FieldSection });
