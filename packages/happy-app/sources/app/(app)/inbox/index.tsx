import * as React from 'react';
import { InboxView } from '@/components/InboxView';
import { PhoneShell } from '@/phone/PhoneShell';
import { useIsTablet } from '@/utils/responsive';

export default function InboxPage() {
    const isTablet = useIsTablet();
    return isTablet ? <InboxView /> : <PhoneShell initialTab="inbox" />;
}
