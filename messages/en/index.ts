import auth from './auth.json';
import common from './common.json';
import deadlines from './deadlines.json';
import history from './history.json';
import home from './home.json';
import landing from './landing.json';
import law from './law.json';
import leave from './leave.json';
import meta from './meta.json';
import payroll from './payroll.json';
import people from './people.json';
import phrases from './phrases.json';
import refusal from './refusal.json';
import settings from './settings.json';
import shell from './shell.json';
import timeOff from './time-off.json';

/** All the text of the interface. Each file is one part of the app. */
const messages = {
  auth,
  common,
  deadlines,
  history,
  home,
  landing,
  law,
  leave,
  meta,
  payroll,
  people,
  phrases,
  refusal,
  settings,
  shell,
  timeOff,
};
export type Messages = typeof messages;
export default messages;
