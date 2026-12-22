import React, { useState } from 'react';
import { View, TextInput, KeyboardAvoidingView, Platform } from 'react-native';
import { Stack, useRouter } from 'expo-router';
import { ItemGroup } from '@/components/ItemGroup';
import { ItemList } from '@/components/ItemList';
import { OrbitButton } from '@/orbit/Button';
import { OrbitText } from '@/orbit/Text';
import { Modal } from '@/modal';
import { t } from '@/text';
import { getServerUrl, setServerUrl, validateServerUrl, getServerInfo } from '@/sync/serverConfig';
import { useUnistyles } from 'react-native-unistyles';

export default function ServerConfigScreen() {
    const { theme } = useUnistyles();
    const o = theme.orbit;
    const router = useRouter();
    const serverInfo = getServerInfo();
    const [inputUrl, setInputUrl] = useState(serverInfo.isCustom ? getServerUrl() : '');
    const [error, setError] = useState<string | null>(null);
    const [isValidating, setIsValidating] = useState(false);

    const validateServer = async (url: string): Promise<boolean> => {
        try {
            setIsValidating(true);
            setError(null);
            
            const response = await fetch(url, {
                method: 'GET',
                headers: {
                    'Accept': 'text/plain'
                }
            });
            
            if (!response.ok) {
                setError(t('server.serverReturnedError'));
                return false;
            }
            
            const text = await response.text();
            if (!text.includes('Welcome to sageControl relay!') && !text.includes('Welcome to Happy Server!')) {
                setError(t('server.notValidHappyServer'));
                return false;
            }
            
            return true;
        } catch (err) {
            setError(t('server.failedToConnectToServer'));
            return false;
        } finally {
            setIsValidating(false);
        }
    };

    const handleSave = async () => {
        if (!inputUrl.trim()) {
            Modal.alert(t('common.error'), t('server.enterServerUrl'));
            return;
        }

        const validation = validateServerUrl(inputUrl);
        if (!validation.valid) {
            setError(validation.error || t('errors.invalidFormat'));
            return;
        }

        // Validate the server
        const isValid = await validateServer(inputUrl);
        if (!isValid) {
            return;
        }

        const confirmed = await Modal.confirm(
            t('server.changeServer'),
            t('server.continueWithServer'),
            { confirmText: t('common.continue'), destructive: true }
        );

        if (confirmed) {
            setServerUrl(inputUrl);
        }
    };

    const handleReset = async () => {
        const confirmed = await Modal.confirm(
            t('server.resetToDefault'),
            t('server.resetServerDefault'),
            { confirmText: t('common.reset'), destructive: true }
        );

        if (confirmed) {
            setServerUrl(null);
            setInputUrl('');
        }
    };

    return (
        <>
            <Stack.Screen
                options={{
                    headerShown: true,
                    headerTitle: t('server.serverConfiguration'),
                    headerBackTitle: t('common.back'),
                }}
            />

            <KeyboardAvoidingView
                style={{ flex: 1 }}
                behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
            >
                <ItemList style={{ flex: 1 }}>
                    <ItemGroup footer={t('server.advancedFeatureFooter')}>
                        <View style={{ padding: o.space[4], gap: o.space[2] }}>
                            <OrbitText variant="micro" tone="soft" weight="semibold" uppercase>{t('server.customServerUrlLabel')}</OrbitText>
                            <TextInput
                                style={[{
                                    backgroundColor: o.colors.raised,
                                    borderWidth: 1,
                                    borderColor: o.colors.hairline,
                                    paddingHorizontal: o.space[3],
                                    paddingVertical: o.space[2],
                                    minHeight: o.size.rowDesktop,
                                    borderRadius: o.radius.control,
                                    fontFamily: o.type.family.mono,
                                    fontSize: o.type.mono.size,
                                    color: o.colors.ink,
                                }, isValidating ? { opacity: 0.6 } : null]}
                                value={inputUrl}
                                onChangeText={(text) => {
                                    setInputUrl(text);
                                    setError(null);
                                }}
                                placeholder={t('common.urlPlaceholder')}
                                placeholderTextColor={o.colors.inkFaint}
                                selectionColor={o.colors.core}
                                autoCapitalize="none"
                                autoCorrect={false}
                                keyboardType="url"
                                editable={!isValidating}
                            />
                            {error ? <OrbitText variant="label" tone="danger">{error}</OrbitText> : null}
                            {isValidating ? <OrbitText variant="label" tone="core">{t('server.validatingServer')}</OrbitText> : null}
                            <View style={{ flexDirection: 'row', gap: o.space[3], paddingTop: o.space[1] }}>
                                <View style={{ flex: 1 }}>
                                    <OrbitButton variant="secondary" label={t('server.resetToDefault')} onPress={handleReset} />
                                </View>
                                <View style={{ flex: 1 }}>
                                    <OrbitButton
                                        variant="primary"
                                        label={isValidating ? t('server.validating') : t('common.save')}
                                        loading={isValidating}
                                        onPress={() => { void handleSave(); }}
                                    />
                                </View>
                            </View>
                            {serverInfo.isCustom ? (
                                <OrbitText variant="label" tone="soft" style={{ textAlign: 'center' }}>{t('server.currentlyUsingCustomServer')}</OrbitText>
                            ) : null}
                        </View>
                    </ItemGroup>
                </ItemList>
            </KeyboardAvoidingView>
        </>
    );
}
