import { useState } from 'react';
import { View } from 'react-native';

import { Field } from '@/components';

import { defineSection } from '../types';
import { Sample } from '../ui';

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
      <Sample label="line (Add tag)">
        <Field value={tag} onChangeText={setTag} variant="line" accessibilityLabel="Tag" />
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
