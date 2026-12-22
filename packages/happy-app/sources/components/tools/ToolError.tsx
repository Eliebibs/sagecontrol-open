import { Text, View } from "react-native";
import { StyleSheet, useUnistyles } from 'react-native-unistyles';
import { Ionicons } from '@expo/vector-icons';
import { parseToolUseError } from '@/utils/toolErrorParser';

export function ToolError(props: { message: string }) {
    const { theme } = useUnistyles();
    const { isToolUseError, errorMessage } = parseToolUseError(props.message);
    const displayMessage = isToolUseError && errorMessage ? errorMessage : props.message;
    
    return (
        <View style={[styles.errorContainer, isToolUseError && styles.toolUseErrorContainer]}>
            {isToolUseError && (
                <Ionicons name="warning" size={16} color={theme.colors.box.warning.text} />
            )}
            <Text style={[styles.errorText, isToolUseError && styles.toolUseErrorText]}>
                {displayMessage}
            </Text>
        </View>
    )
}

const styles = StyleSheet.create((theme) => ({
    errorContainer: {
        flexDirection: 'row',
        alignItems: 'flex-start',
        gap: theme.spacing.sm,
        backgroundColor: theme.colors.box.error.background,
        borderRadius: theme.radius.md,
        padding: theme.spacing.md,
        borderWidth: 1,
        borderColor: theme.colors.box.error.border,
        marginBottom: theme.spacing.md,
        maxHeight: 115,
        overflow: 'hidden',
    },
    toolUseErrorContainer: {
        backgroundColor: theme.colors.box.error.background,
        borderColor: theme.colors.box.error.border,
    },
    errorText: {
        fontSize: theme.typography.size.small,
        lineHeight: theme.typography.lineHeight.small,
        fontFamily: theme.typography.family.mono,
        color: theme.colors.box.error.text,
        flex: 1,
    },
    toolUseErrorText: {
        color: theme.colors.box.error.text,
    },
}));