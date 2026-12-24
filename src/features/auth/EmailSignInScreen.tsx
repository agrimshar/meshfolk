import { useEffect, useRef } from 'react';
import { View } from 'react-native';

import { Button, CheckRow, Field, IconButton, icons, Screen, StatusText, Text, useTitleFocus, type TextInputRef } from '@/components';
import { useTheme } from '@/theme';

import { AccountForm } from './AccountForm';
import { useEmailSignIn } from './useEmailSignIn';

/**
 * Email (not drawn in the frames). Route: app/(auth)/email.tsx. One screen, four steps: sign in,
 * create an account, set a new password with an emailed code, confirm a new address.
 *
 * Back, the title and one line under it, the fields that step needs, then the filled button at
 * the foot with what went wrong or happened under it, and the way to the other step. It opens on
 * the email field, and a change of step goes to the first field that is still empty, so the
 * keyboard stays up (the form around the fields says the new title). Only when a code is on its way
 * does the focus go to the title: the person has to read what comes, and leaves for their mail.
 */
export function EmailSignInScreen() {
  const theme = useTheme();
  const m = useEmailSignIn();
  const title = useTitleFocus(m.mode, m.show.code);
  // Return moves on to the next field, with the keyboard kept up.
  const email = useRef<TextInputRef>(null);
  const password = useRef<TextInputRef>(null);
  const step = useRef(m.mode);
  const toPassword = m.show.password && m.email !== '';
  useEffect(() => {
    if (step.current === m.mode) return;
    step.current = m.mode;
    if (!m.show.code) (toPassword ? password : email).current?.focus();
  }, [m.mode, m.show.code, toPassword]);

  return (
    <Screen top={48} bottom={24} padX={24} keyboard scroll>
      <View style={{ flexDirection: 'row' }}>
        <IconButton icon={icons.back} accessibilityLabel={m.copy.back} onPress={m.back} />
      </View>
      <Text variant="display" accessibilityRole="header" style={{ marginTop: theme.space[4] }} {...title}>
        {m.title}
      </Text>
      {m.lead ? (
        <Text variant="body" color="onSurfaceVariant" style={{ marginTop: theme.space[2] }}>
          {m.lead}
        </Text>
      ) : null}
      <AccountForm title={m.title} style={{ marginTop: theme.space[6], gap: theme.space[3] }}>
        {m.show.email ? (
          <Field
            ref={email}
            value={m.email}
            onChangeText={m.setEmail}
            accessibilityLabel={m.copy.emailLabel}
            placeholder={m.copy.emailLabel}
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete={m.mode === 'signUp' ? 'email' : 'username'}
            textContentType="username"
            returnKeyType={m.show.password ? 'next' : 'go'}
            submitBehavior="submit"
            onSubmitEditing={m.show.password ? () => password.current?.focus() : m.submit}
            autoFocus
            error={m.errors.email}
          />
        ) : null}
        {m.show.code ? (
          <Field
            value={m.code}
            onChangeText={m.setCode}
            accessibilityLabel={m.copy.codeLabel}
            placeholder={m.copy.codeLabel}
            keyboardType="number-pad"
            autoComplete="one-time-code"
            textContentType="oneTimeCode"
            returnKeyType={m.show.password ? 'next' : 'go'}
            submitBehavior="submit"
            onSubmitEditing={m.show.password ? () => password.current?.focus() : m.submit}
            error={m.errors.code}
          />
        ) : null}
        {m.show.password ? (
          <Field
            ref={password}
            value={m.password.value}
            onChangeText={m.password.set}
            accessibilityLabel={m.password.label}
            placeholder={m.password.label}
            secureTextEntry={!m.password.shown}
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete={m.password.isNew ? 'new-password' : 'current-password'}
            textContentType={m.password.isNew ? 'newPassword' : 'password'}
            returnKeyType="go"
            onSubmitEditing={m.submit}
            hint={m.password.hint}
            error={m.errors.password}
            trailing={
              <IconButton
                variant="plain"
                icon={m.password.shown ? icons.hidePassword : icons.showPassword}
                accessibilityLabel={m.password.toggleLabel}
                onPress={m.password.toggle}
              />
            }
          />
        ) : null}
        {m.adult ? (
          <View>
            <CheckRow label={m.adult.label} checked={m.adult.checked} onToggle={m.adult.toggle} />
            <StatusText tone="danger">{m.adult.error}</StatusText>
          </View>
        ) : null}
        {m.forgot ? <Button variant="text" size="sm" label={m.copy.forgot} onPress={m.forgot} style={{ marginLeft: -theme.space[4] }} /> : null}
      </AccountForm>
      <View style={{ marginTop: 'auto', paddingTop: theme.space[6], gap: theme.space[2] }}>
        <Button block label={m.submitLabel} loading={m.pending === 'submit'} onPress={m.submit} />
        <StatusText tone="danger" align="center">
          {m.errors.form}
        </StatusText>
        <StatusText align="center">{m.notice}</StatusText>
        {m.resend ? <Button variant="text" block label={m.copy.resend} loading={m.pending === 'resend'} onPress={m.resend} /> : null}
        {m.switchLabel ? <Button variant="text" block label={m.switchLabel} disabled={m.pending !== null} onPress={m.switchMode} /> : null}
      </View>
    </Screen>
  );
}
