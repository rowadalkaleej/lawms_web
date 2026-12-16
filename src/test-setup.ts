// Unit tests: both dictionaries available at once (the app loads them lazily, one per language).
import ar from './app/core/i18n/ar.json';
import en from './app/core/i18n/en.json';
import { registerDictionary } from './app/core/i18n/language.service';

registerDictionary('ar', ar);
registerDictionary('en', en);
