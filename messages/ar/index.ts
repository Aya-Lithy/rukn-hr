import type { Messages } from '../en';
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

/** The compiler checks that Arabic has every message that English has. */
const messages: Messages = {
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
export default messages;
