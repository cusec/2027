import {getRequestConfig} from 'next-intl/server';
import {hasLocale} from 'next-intl';
import {routing} from './routing';
import {isPublicScheduleEnabled} from '@/lib/scheduleVisibility';
 
export default getRequestConfig(async ({requestLocale}) => {
  const requested = await requestLocale;
  const locale = hasLocale(routing.locales, requested)
    ? requested
    : routing.defaultLocale;
 
  const messages = (await import(`../../messages/${locale}.json`)).default;
  if (isPublicScheduleEnabled()) return {locale, messages};

  // The client provider serializes these messages into every localized page.
  const publicMessages = {...messages.V2};
  delete publicMessages.schedule;
  return {locale, messages: {...messages, V2: publicMessages}};
});