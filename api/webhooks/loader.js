import {__VARMAINNAME__} from "../common/constants.js";
import { run as lrun } from './location.js';
import { run as crun } from './codewrappers.js';
import { run } from './main.js'
let data=window[`__${__VARMAINNAME__}`];
delete window[`__${__VARMAINNAME__}`];
crun(`$${__VARMAINNAME__}$eval`, data)
lrun(`$${__VARMAINNAME__}$location`, `$${__VARMAINNAME__}$prop`,`$${__VARMAINNAME__}$eval`, `$${__VARMAINNAME__}$url`, `$${__VARMAINNAME__}$meta`)
run()