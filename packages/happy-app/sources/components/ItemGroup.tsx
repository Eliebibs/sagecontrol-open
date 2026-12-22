import * as React from 'react';
import { View, StyleProp, ViewStyle, TextStyle } from 'react-native';
import { useUnistyles } from 'react-native-unistyles';
import { layout } from './layout';
import { OrbitText } from '@/orbit/Text';

interface ItemChildProps {
    showDivider?: boolean;
    [key: string]: any;
}

export interface ItemGroupProps {
    title?: string | React.ReactNode;
    footer?: string;
    children: React.ReactNode;
    style?: StyleProp<ViewStyle>;
    headerStyle?: StyleProp<ViewStyle>;
    footerStyle?: StyleProp<ViewStyle>;
    titleStyle?: StyleProp<TextStyle>;
    footerTextStyle?: StyleProp<TextStyle>;
    containerStyle?: StyleProp<ViewStyle>;
}

export const ItemGroup = React.memo<ItemGroupProps>((props) => {
    const { theme } = useUnistyles();
    const o = theme.orbit;
    const { title, footer, children, style, headerStyle, footerStyle, titleStyle, footerTextStyle, containerStyle } = props;
    const count = React.Children.count(children);

    return (
        <View style={[{ alignItems: 'center', paddingHorizontal: o.space[4] }, style]}>
            <View style={{ width: '100%', maxWidth: layout.maxWidth }}>
                {title ? (
                    <View style={[{ paddingTop: o.space[5], paddingBottom: o.space[2], paddingHorizontal: o.space[3] }, headerStyle]}>
                        {typeof title === 'string' ? (
                            <OrbitText variant="micro" tone="soft" weight="semibold" uppercase style={titleStyle}>{title}</OrbitText>
                        ) : title}
                    </View>
                ) : (
                    <View style={{ height: o.space[4] }} />
                )}

                <View
                    style={[{
                        backgroundColor: o.colors.panel,
                        borderRadius: o.radius.card,
                        borderWidth: 1,
                        borderColor: o.colors.hairline,
                        overflow: 'hidden',
                    }, containerStyle]}
                >
                    {React.Children.map(children, (child, index) => {
                        if (React.isValidElement<ItemChildProps>(child)) {
                            if (child.type === React.Fragment) return child;
                            const isLast = index === count - 1;
                            const childProps = child.props as ItemChildProps;
                            return React.cloneElement(child, {
                                ...childProps,
                                showDivider: !isLast && childProps.showDivider !== false,
                            });
                        }
                        return child;
                    })}
                </View>

                {footer ? (
                    <View style={[{ paddingTop: o.space[2], paddingHorizontal: o.space[3] }, footerStyle]}>
                        <OrbitText variant="label" tone="faint" style={footerTextStyle}>{footer}</OrbitText>
                    </View>
                ) : null}
            </View>
        </View>
    );
});
