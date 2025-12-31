/**
 * BetBurger API Service
 * 
 * This module provides a clean interface to fetch both valuebets and surebets
 * from the BetBurger API with proper data processing and Excel export capabilities.
 * 
 * @module betburger
 */

import httpClient from "./httpClient.js";
import fs from "fs/promises";
import xlsx from "xlsx";
import path from "path";

// ============================================================================
// CONFIGURATION
// ============================================================================

/**
 * API endpoints for different bet types
 */
const API_ENDPOINTS = {
  valuebet: 'https://rest-api-pr.betburger.com/api/v1/valuebets/bot_pro_search',
  surebet: 'https://rest-api-pr.betburger.com/api/v1/arbs/pro_search'
};

/**
 * Request body for valuebet API
 */
const VALUEBET_SEARCH_BODY =
  "auto_update=true&notification_sound=false&notification_popup=false&show_event_arbs=true&grouped=true&per_page=30&sort_by=valuebet_percent&koef_format=decimal&mode=&event_id=411109569&q=&event_arb_types%5B%5D=1&event_arb_types%5B%5D=2&event_arb_types%5B%5D=3&event_arb_types%5B%5D=4&event_arb_types%5B%5D=5&event_arb_types%5B%5D=6&event_arb_types%5B%5D=7&event_arb_types%5B%5D=8&event_arb_types%5B%5D=9&event_arb_types%5B%5D=10&search_filter%5B%5D=162284&is_live=false&bk_ids%5B%5D=1&bk_ids%5B%5D=2&bk_ids%5B%5D=3&bk_ids%5B%5D=4&bk_ids%5B%5D=5&bk_ids%5B%5D=6&bk_ids%5B%5D=7&bk_ids%5B%5D=8&bk_ids%5B%5D=9&bk_ids%5B%5D=10&bk_ids%5B%5D=11&bk_ids%5B%5D=12&bk_ids%5B%5D=13&bk_ids%5B%5D=14&bk_ids%5B%5D=15&bk_ids%5B%5D=16&bk_ids%5B%5D=17&bk_ids%5B%5D=18&bk_ids%5B%5D=19&bk_ids%5B%5D=20&bk_ids%5B%5D=21&bk_ids%5B%5D=22&bk_ids%5B%5D=23&bk_ids%5B%5D=24&bk_ids%5B%5D=25&bk_ids%5B%5D=26&bk_ids%5B%5D=27&bk_ids%5B%5D=28&bk_ids%5B%5D=29&bk_ids%5B%5D=30&bk_ids%5B%5D=31&bk_ids%5B%5D=32&bk_ids%5B%5D=33&bk_ids%5B%5D=34&bk_ids%5B%5D=35&bk_ids%5B%5D=36&bk_ids%5B%5D=37&bk_ids%5B%5D=38&bk_ids%5B%5D=39&bk_ids%5B%5D=40&bk_ids%5B%5D=41&bk_ids%5B%5D=42&bk_ids%5B%5D=43&bk_ids%5B%5D=44&bk_ids%5B%5D=45&bk_ids%5B%5D=46&bk_ids%5B%5D=47&bk_ids%5B%5D=48&bk_ids%5B%5D=49&bk_ids%5B%5D=50&bk_ids%5B%5D=51&bk_ids%5B%5D=52&bk_ids%5B%5D=53&bk_ids%5B%5D=54&bk_ids%5B%5D=55&bk_ids%5B%5D=56&bk_ids%5B%5D=57&bk_ids%5B%5D=58&bk_ids%5B%5D=59&bk_ids%5B%5D=60&bk_ids%5B%5D=61&bk_ids%5B%5D=62&bk_ids%5B%5D=63&bk_ids%5B%5D=64&bk_ids%5B%5D=65&bk_ids%5B%5D=66&bk_ids%5B%5D=67&bk_ids%5B%5D=68&bk_ids%5B%5D=69&bk_ids%5B%5D=70&bk_ids%5B%5D=71&bk_ids%5B%5D=72&bk_ids%5B%5D=73&bk_ids%5B%5D=74&bk_ids%5B%5D=75&bk_ids%5B%5D=76&bk_ids%5B%5D=77&bk_ids%5B%5D=78&bk_ids%5B%5D=79&bk_ids%5B%5D=80&bk_ids%5B%5D=81&bk_ids%5B%5D=82&bk_ids%5B%5D=83&bk_ids%5B%5D=84&bk_ids%5B%5D=85&bk_ids%5B%5D=86&bk_ids%5B%5D=87&bk_ids%5B%5D=88&bk_ids%5B%5D=89&bk_ids%5B%5D=90&bk_ids%5B%5D=91&bk_ids%5B%5D=92&bk_ids%5B%5D=93&bk_ids%5B%5D=94&bk_ids%5B%5D=95&bk_ids%5B%5D=96&bk_ids%5B%5D=97&bk_ids%5B%5D=98&bk_ids%5B%5D=99&bk_ids%5B%5D=100&bk_ids%5B%5D=101&bk_ids%5B%5D=102&bk_ids%5B%5D=103&bk_ids%5B%5D=104&bk_ids%5B%5D=105&bk_ids%5B%5D=106&bk_ids%5B%5D=107&bk_ids%5B%5D=108&bk_ids%5B%5D=109&bk_ids%5B%5D=110&bk_ids%5B%5D=111&bk_ids%5B%5D=112&bk_ids%5B%5D=113&bk_ids%5B%5D=114&bk_ids%5B%5D=115&bk_ids%5B%5D=116&bk_ids%5B%5D=117&bk_ids%5B%5D=118&bk_ids%5B%5D=119&bk_ids%5B%5D=120&bk_ids%5B%5D=121&bk_ids%5B%5D=122&bk_ids%5B%5D=123&bk_ids%5B%5D=124&bk_ids%5B%5D=125&bk_ids%5B%5D=126&bk_ids%5B%5D=127&bk_ids%5B%5D=128&bk_ids%5B%5D=129&bk_ids%5B%5D=130&bk_ids%5B%5D=131&bk_ids%5B%5D=132&bk_ids%5B%5D=133&bk_ids%5B%5D=134&bk_ids%5B%5D=135&bk_ids%5B%5D=136&bk_ids%5B%5D=137&bk_ids%5B%5D=138&bk_ids%5B%5D=139&bk_ids%5B%5D=140&bk_ids%5B%5D=141&bk_ids%5B%5D=142&bk_ids%5B%5D=143&bk_ids%5B%5D=144&bk_ids%5B%5D=145&bk_ids%5B%5D=146&bk_ids%5B%5D=147&bk_ids%5B%5D=148&bk_ids%5B%5D=149&bk_ids%5B%5D=150&bk_ids%5B%5D=151&bk_ids%5B%5D=152&bk_ids%5B%5D=153&bk_ids%5B%5D=154&bk_ids%5B%5D=155&bk_ids%5B%5D=156&bk_ids%5B%5D=157&bk_ids%5B%5D=158&bk_ids%5B%5D=159&bk_ids%5B%5D=160&bk_ids%5B%5D=161&bk_ids%5B%5D=162&bk_ids%5B%5D=163&bk_ids%5B%5D=164&bk_ids%5B%5D=165&bk_ids%5B%5D=166&bk_ids%5B%5D=167&bk_ids%5B%5D=168&bk_ids%5B%5D=169&bk_ids%5B%5D=170&bk_ids%5B%5D=171&bk_ids%5B%5D=172&bk_ids%5B%5D=173&bk_ids%5B%5D=174&bk_ids%5B%5D=175&bk_ids%5B%5D=176&bk_ids%5B%5D=177&bk_ids%5B%5D=178&bk_ids%5B%5D=179&bk_ids%5B%5D=180&bk_ids%5B%5D=181&bk_ids%5B%5D=182&bk_ids%5B%5D=183&bk_ids%5B%5D=184&bk_ids%5B%5D=185&bk_ids%5B%5D=186&bk_ids%5B%5D=187&bk_ids%5B%5D=188&bk_ids%5B%5D=189&bk_ids%5B%5D=190&bk_ids%5B%5D=191&bk_ids%5B%5D=192&bk_ids%5B%5D=193&bk_ids%5B%5D=194&bk_ids%5B%5D=195&bk_ids%5B%5D=196&bk_ids%5B%5D=197&bk_ids%5B%5D=198&bk_ids%5B%5D=199&bk_ids%5B%5D=200&bk_ids%5B%5D=201&bk_ids%5B%5D=202&bk_ids%5B%5D=203&bk_ids%5B%5D=204&bk_ids%5B%5D=205&bk_ids%5B%5D=207&bk_ids%5B%5D=208&bk_ids%5B%5D=209&bk_ids%5B%5D=210&bk_ids%5B%5D=211&bk_ids%5B%5D=212&bk_ids%5B%5D=213&bk_ids%5B%5D=214&bk_ids%5B%5D=215&bk_ids%5B%5D=216&bk_ids%5B%5D=217&bk_ids%5B%5D=218&bk_ids%5B%5D=219&bk_ids%5B%5D=220&bk_ids%5B%5D=221&bk_ids%5B%5D=222&bk_ids%5B%5D=223&bk_ids%5B%5D=224&bk_ids%5B%5D=245&bk_ids%5B%5D=246&bk_ids%5B%5D=247&bk_ids%5B%5D=248&bk_ids%5B%5D=249&bk_ids%5B%5D=250&bk_ids%5B%5D=251&bk_ids%5B%5D=252&bk_ids%5B%5D=253&bk_ids%5B%5D=254&bk_ids%5B%5D=255&bk_ids%5B%5D=256&bk_ids%5B%5D=257&bk_ids%5B%5D=258&bk_ids%5B%5D=259&bk_ids%5B%5D=260&bk_ids%5B%5D=261&bk_ids%5B%5D=262&bk_ids%5B%5D=263&bk_ids%5B%5D=264&bk_ids%5B%5D=265&bk_ids%5B%5D=266&bk_ids%5B%5D=267&bk_ids%5B%5D=268&bk_ids%5B%5D=269&bk_ids%5B%5D=270&bk_ids%5B%5D=271&bk_ids%5B%5D=272&bk_ids%5B%5D=273&bk_ids%5B%5D=274&bk_ids%5B%5D=275&bk_ids%5B%5D=276&bk_ids%5B%5D=277&bk_ids%5B%5D=278&bk_ids%5B%5D=279&bk_ids%5B%5D=281&bk_ids%5B%5D=282&bk_ids%5B%5D=283&bk_ids%5B%5D=284&bk_ids%5B%5D=285&bk_ids%5B%5D=286&bk_ids%5B%5D=287&bk_ids%5B%5D=288&bk_ids%5B%5D=289&bk_ids%5B%5D=290&bk_ids%5B%5D=291&bk_ids%5B%5D=292&bk_ids%5B%5D=293&bk_ids%5B%5D=294&bk_ids%5B%5D=295&bk_ids%5B%5D=296&bk_ids%5B%5D=297&bk_ids%5B%5D=298&bk_ids%5B%5D=300&bk_ids%5B%5D=301&bk_ids%5B%5D=302&bk_ids%5B%5D=303&bk_ids%5B%5D=304&bk_ids%5B%5D=305&bk_ids%5B%5D=306&bk_ids%5B%5D=307&bk_ids%5B%5D=308&bk_ids%5B%5D=309&bk_ids%5B%5D=310&bk_ids%5B%5D=311&bk_ids%5B%5D=312&bk_ids%5B%5D=313&bk_ids%5B%5D=314&bk_ids%5B%5D=315&bk_ids%5B%5D=316&bk_ids%5B%5D=317&bk_ids%5B%5D=318&bk_ids%5B%5D=319&bk_ids%5B%5D=320&bk_ids%5B%5D=321&bk_ids%5B%5D=322&bk_ids%5B%5D=323&bk_ids%5B%5D=324&bk_ids%5B%5D=325&bk_ids%5B%5D=326&bk_ids%5B%5D=327&bk_ids%5B%5D=328&bk_ids%5B%5D=329&bk_ids%5B%5D=330&bk_ids%5B%5D=331&bk_ids%5B%5D=332&bk_ids%5B%5D=333&bk_ids%5B%5D=334&bk_ids%5B%5D=335&bk_ids%5B%5D=336&bk_ids%5B%5D=337&bk_ids%5B%5D=338&bk_ids%5B%5D=339&bk_ids%5B%5D=340&bk_ids%5B%5D=341&bk_ids%5B%5D=342&bk_ids%5B%5D=343&bk_ids%5B%5D=344&bk_ids%5B%5D=345&bk_ids%5B%5D=346&bk_ids%5B%5D=347&bk_ids%5B%5D=350&bk_ids%5B%5D=351&bk_ids%5B%5D=352&bk_ids%5B%5D=353&bk_ids%5B%5D=354&bk_ids%5B%5D=355&bk_ids%5B%5D=356&bk_ids%5B%5D=357&bk_ids%5B%5D=358&bk_ids%5B%5D=359&bk_ids%5B%5D=360&bk_ids%5B%5D=400&bk_ids%5B%5D=401&bk_ids%5B%5D=402&bk_ids%5B%5D=403&bk_ids%5B%5D=404&bk_ids%5B%5D=405&bk_ids%5B%5D=407&bk_ids%5B%5D=408&bk_ids%5B%5D=409&bk_ids%5B%5D=410&bk_ids%5B%5D=411&bk_ids%5B%5D=412&bk_ids%5B%5D=413&bk_ids%5B%5D=414&bk_ids%5B%5D=415&bk_ids%5B%5D=416&bk_ids%5B%5D=417&bk_ids%5B%5D=418&bk_ids%5B%5D=419&bk_ids%5B%5D=420&bk_ids%5B%5D=421&bk_ids%5B%5D=422&bk_ids%5B%5D=423&bk_ids%5B%5D=424&bk_ids%5B%5D=425&bk_ids%5B%5D=426&bk_ids%5B%5D=427&bk_ids%5B%5D=428&bk_ids%5B%5D=429&bk_ids%5B%5D=430&bk_ids%5B%5D=431&bk_ids%5B%5D=432&bk_ids%5B%5D=433&bk_ids%5B%5D=434&bk_ids%5B%5D=435&bk_ids%5B%5D=436&bk_ids%5B%5D=437&bk_ids%5B%5D=438&bk_ids%5B%5D=439&bk_ids%5B%5D=440&bk_ids%5B%5D=441&bk_ids%5B%5D=442&bk_ids%5B%5D=443&bk_ids%5B%5D=444&bk_ids%5B%5D=445&bk_ids%5B%5D=446&bk_ids%5B%5D=447&bk_ids%5B%5D=448&bk_ids%5B%5D=449&bk_ids%5B%5D=450&bk_ids%5B%5D=451&bk_ids%5B%5D=452&bk_ids%5B%5D=453&bk_ids%5B%5D=454&bk_ids%5B%5D=455&bk_ids%5B%5D=456&bk_ids%5B%5D=457&bk_ids%5B%5D=458&bk_ids%5B%5D=459&bk_ids%5B%5D=460&bk_ids%5B%5D=461&bk_ids%5B%5D=462&bk_ids%5B%5D=463&bk_ids%5B%5D=464&bk_ids%5B%5D=465&bk_ids%5B%5D=466&bk_ids%5B%5D=467&bk_ids%5B%5D=468&bk_ids%5B%5D=469&bk_ids%5B%5D=470&bk_ids%5B%5D=471&bk_ids%5B%5D=472&bk_ids%5B%5D=473&bk_ids%5B%5D=474&bk_ids%5B%5D=475&bk_ids%5B%5D=476&bk_ids%5B%5D=477&bk_ids%5B%5D=478&bk_ids%5B%5D=479&bk_ids%5B%5D=480&bk_ids%5B%5D=481&bk_ids%5B%5D=482&bk_ids%5B%5D=483&bk_ids%5B%5D=484&bk_ids%5B%5D=485&bk_ids%5B%5D=486&bk_ids%5B%5D=487&bk_ids%5B%5D=488&bk_ids%5B%5D=489&bk_ids%5B%5D=490&bk_ids%5B%5D=491&bk_ids%5B%5D=492&bk_ids%5B%5D=493&bk_ids%5B%5D=494&bk_ids%5B%5D=495&bk_ids%5B%5D=496&bk_ids%5B%5D=497&bk_ids%5B%5D=498&bk_ids%5B%5D=499&bk_ids%5B%5D=500&bk_ids%5B%5D=501&bk_ids%5B%5D=502&bk_ids%5B%5D=503&bk_ids%5B%5D=504&bk_ids%5B%5D=505&bk_ids%5B%5D=506&bk_ids%5B%5D=507&bk_ids%5B%5D=508&bk_ids%5B%5D=509&bk_ids%5B%5D=510&bk_ids%5B%5D=511&bk_ids%5B%5D=512&bk_ids%5B%5D=513&bk_ids%5B%5D=514&bk_ids%5B%5D=515&bk_ids%5B%5D=516&bk_ids%5B%5D=517&bk_ids%5B%5D=518&bk_ids%5B%5D=519&bk_ids%5B%5D=600&bk_ids%5B%5D=601&bk_ids%5B%5D=602&bk_ids%5B%5D=603&bk_ids%5B%5D=604&bk_ids%5B%5D=605&bk_ids%5B%5D=606&bk_ids%5B%5D=607&bk_ids%5B%5D=608&bk_ids%5B%5D=609&bk_ids%5B%5D=610&bk_ids%5B%5D=611&bk_ids%5B%5D=612&bk_ids%5B%5D=613&bk_ids%5B%5D=614&bk_ids%5B%5D=615&bk_ids%5B%5D=616&bk_ids%5B%5D=617&bk_ids%5B%5D=618&bk_ids%5B%5D=619&bk_ids%5B%5D=700&bk_ids%5B%5D=701&bk_ids%5B%5D=702&bk_ids%5B%5D=703&bk_ids%5B%5D=704&bk_ids%5B%5D=705&bk_ids%5B%5D=706&bk_ids%5B%5D=707";

/**
 * Request body for surebet API
 */
const SUREBET_SEARCH_BODY =
  "auto_update=true&notification_sound=false&notification_popup=true&show_event_arbs=true&grouped=false&per_page=20&sort_by=percent&koef_format=decimal&mode=&event_id=&q=&event_arb_types%5B%5D=1&event_arb_types%5B%5D=2&event_arb_types%5B%5D=3&event_arb_types%5B%5D=4&event_arb_types%5B%5D=5&event_arb_types%5B%5D=6&event_arb_types%5B%5D=7&event_arb_types%5B%5D=8&event_arb_types%5B%5D=9&event_arb_types%5B%5D=10&search_filter%5B%5D=1261129&is_live=false&bk_ids%5B%5D=1&bk_ids%5B%5D=2&bk_ids%5B%5D=3&bk_ids%5B%5D=4&bk_ids%5B%5D=5&bk_ids%5B%5D=6&bk_ids%5B%5D=7&bk_ids%5B%5D=8&bk_ids%5B%5D=9&bk_ids%5B%5D=10&bk_ids%5B%5D=11&bk_ids%5B%5D=12&bk_ids%5B%5D=13&bk_ids%5B%5D=14&bk_ids%5B%5D=15&bk_ids%5B%5D=16&bk_ids%5B%5D=17&bk_ids%5B%5D=18&bk_ids%5B%5D=19&bk_ids%5B%5D=20&bk_ids%5B%5D=21&bk_ids%5B%5D=22&bk_ids%5B%5D=23&bk_ids%5B%5D=24&bk_ids%5B%5D=25&bk_ids%5B%5D=26&bk_ids%5B%5D=27&bk_ids%5B%5D=28&bk_ids%5B%5D=29&bk_ids%5B%5D=30&bk_ids%5B%5D=31&bk_ids%5B%5D=32&bk_ids%5B%5D=33&bk_ids%5B%5D=34&bk_ids%5B%5D=35&bk_ids%5B%5D=36&bk_ids%5B%5D=37&bk_ids%5B%5D=38&bk_ids%5B%5D=39&bk_ids%5B%5D=40&bk_ids%5B%5D=41&bk_ids%5B%5D=42&bk_ids%5B%5D=43&bk_ids%5B%5D=44&bk_ids%5B%5D=45&bk_ids%5B%5D=46&bk_ids%5B%5D=47&bk_ids%5B%5D=48&bk_ids%5B%5D=49&bk_ids%5B%5D=50&bk_ids%5B%5D=51&bk_ids%5B%5D=52&bk_ids%5B%5D=53&bk_ids%5B%5D=54&bk_ids%5B%5D=55&bk_ids%5B%5D=56&bk_ids%5B%5D=57&bk_ids%5B%5D=58&bk_ids%5B%5D=59&bk_ids%5B%5D=60&bk_ids%5B%5D=61&bk_ids%5B%5D=62&bk_ids%5B%5D=63&bk_ids%5B%5D=64&bk_ids%5B%5D=65&bk_ids%5B%5D=66&bk_ids%5B%5D=67&bk_ids%5B%5D=68&bk_ids%5B%5D=69&bk_ids%5B%5D=70&bk_ids%5B%5D=71&bk_ids%5B%5D=72&bk_ids%5B%5D=73&bk_ids%5B%5D=74&bk_ids%5B%5D=75&bk_ids%5B%5D=76&bk_ids%5B%5D=77&bk_ids%5B%5D=78&bk_ids%5B%5D=79&bk_ids%5B%5D=80&bk_ids%5B%5D=81&bk_ids%5B%5D=82&bk_ids%5B%5D=83&bk_ids%5B%5D=84&bk_ids%5B%5D=85&bk_ids%5B%5D=86&bk_ids%5B%5D=87&bk_ids%5B%5D=88&bk_ids%5B%5D=89&bk_ids%5B%5D=90&bk_ids%5B%5D=91&bk_ids%5B%5D=92&bk_ids%5B%5D=93&bk_ids%5B%5D=94&bk_ids%5B%5D=95&bk_ids%5B%5D=96&bk_ids%5B%5D=97&bk_ids%5B%5D=98&bk_ids%5B%5D=99&bk_ids%5B%5D=100&bk_ids%5B%5D=101&bk_ids%5B%5D=102&bk_ids%5B%5D=103&bk_ids%5B%5D=104&bk_ids%5B%5D=105&bk_ids%5B%5D=106&bk_ids%5B%5D=107&bk_ids%5B%5D=108&bk_ids%5B%5D=109&bk_ids%5B%5D=110&bk_ids%5B%5D=111&bk_ids%5B%5D=112&bk_ids%5B%5D=113&bk_ids%5B%5D=114&bk_ids%5B%5D=115&bk_ids%5B%5D=116&bk_ids%5B%5D=117&bk_ids%5B%5D=118&bk_ids%5B%5D=119&bk_ids%5B%5D=120&bk_ids%5B%5D=121&bk_ids%5B%5D=122&bk_ids%5B%5D=123&bk_ids%5B%5D=124&bk_ids%5B%5D=125&bk_ids%5B%5D=126&bk_ids%5B%5D=127&bk_ids%5B%5D=128&bk_ids%5B%5D=129&bk_ids%5B%5D=130&bk_ids%5B%5D=131&bk_ids%5B%5D=132&bk_ids%5B%5D=133&bk_ids%5B%5D=134&bk_ids%5B%5D=135&bk_ids%5B%5D=136&bk_ids%5B%5D=137&bk_ids%5B%5D=138&bk_ids%5B%5D=139&bk_ids%5B%5D=140&bk_ids%5B%5D=141&bk_ids%5B%5D=142&bk_ids%5B%5D=143&bk_ids%5B%5D=144&bk_ids%5B%5D=145&bk_ids%5B%5D=146&bk_ids%5B%5D=147&bk_ids%5B%5D=148&bk_ids%5B%5D=149&bk_ids%5B%5D=150&bk_ids%5B%5D=151&bk_ids%5B%5D=152&bk_ids%5B%5D=153&bk_ids%5B%5D=154&bk_ids%5B%5D=155&bk_ids%5B%5D=156&bk_ids%5B%5D=157&bk_ids%5B%5D=158&bk_ids%5B%5D=159&bk_ids%5B%5D=160&bk_ids%5B%5D=161&bk_ids%5B%5D=162&bk_ids%5B%5D=163&bk_ids%5B%5D=164&bk_ids%5B%5D=165&bk_ids%5B%5D=166&bk_ids%5B%5D=167&bk_ids%5B%5D=168&bk_ids%5B%5D=169&bk_ids%5B%5D=170&bk_ids%5B%5D=171&bk_ids%5B%5D=172&bk_ids%5B%5D=173&bk_ids%5B%5D=174&bk_ids%5B%5D=175&bk_ids%5B%5D=176&bk_ids%5B%5D=177&bk_ids%5B%5D=178&bk_ids%5B%5D=179&bk_ids%5B%5D=180&bk_ids%5B%5D=181&bk_ids%5B%5D=182&bk_ids%5B%5D=183&bk_ids%5B%5D=184&bk_ids%5B%5D=185&bk_ids%5B%5D=186&bk_ids%5B%5D=187&bk_ids%5B%5D=188&bk_ids%5B%5D=189&bk_ids%5B%5D=190&bk_ids%5B%5D=191&bk_ids%5B%5D=192&bk_ids%5B%5D=193&bk_ids%5B%5D=194&bk_ids%5B%5D=195&bk_ids%5B%5D=196&bk_ids%5B%5D=197&bk_ids%5B%5D=198&bk_ids%5B%5D=199&bk_ids%5B%5D=200&bk_ids%5B%5D=201&bk_ids%5B%5D=202&bk_ids%5B%5D=203&bk_ids%5B%5D=204&bk_ids%5B%5D=205&bk_ids%5B%5D=207&bk_ids%5B%5D=208&bk_ids%5B%5D=209&bk_ids%5B%5D=210&bk_ids%5B%5D=211&bk_ids%5B%5D=212&bk_ids%5B%5D=213&bk_ids%5B%5D=214&bk_ids%5B%5D=215&bk_ids%5B%5D=216&bk_ids%5B%5D=217&bk_ids%5B%5D=218&bk_ids%5B%5D=219&bk_ids%5B%5D=220&bk_ids%5B%5D=221&bk_ids%5B%5D=222&bk_ids%5B%5D=223&bk_ids%5B%5D=224&bk_ids%5B%5D=245&bk_ids%5B%5D=246&bk_ids%5B%5D=247&bk_ids%5B%5D=248&bk_ids%5B%5D=249&bk_ids%5B%5D=250&bk_ids%5B%5D=251&bk_ids%5B%5D=252&bk_ids%5B%5D=253&bk_ids%5B%5D=254&bk_ids%5B%5D=255&bk_ids%5B%5D=256&bk_ids%5B%5D=257&bk_ids%5B%5D=258&bk_ids%5B%5D=259&bk_ids%5B%5D=260&bk_ids%5B%5D=261&bk_ids%5B%5D=262&bk_ids%5B%5D=263&bk_ids%5B%5D=264&bk_ids%5B%5D=265&bk_ids%5B%5D=266&bk_ids%5B%5D=267&bk_ids%5B%5D=268&bk_ids%5B%5D=269&bk_ids%5B%5D=270&bk_ids%5B%5D=271&bk_ids%5B%5D=272&bk_ids%5B%5D=273&bk_ids%5B%5D=274&bk_ids%5B%5D=275&bk_ids%5B%5D=276&bk_ids%5B%5D=277&bk_ids%5B%5D=278&bk_ids%5B%5D=279&bk_ids%5B%5D=281&bk_ids%5B%5D=282&bk_ids%5B%5D=283&bk_ids%5B%5D=284&bk_ids%5B%5D=285&bk_ids%5B%5D=286&bk_ids%5B%5D=287&bk_ids%5B%5D=288&bk_ids%5B%5D=289&bk_ids%5B%5D=290&bk_ids%5B%5D=291&bk_ids%5B%5D=292&bk_ids%5B%5D=293&bk_ids%5B%5D=294&bk_ids%5B%5D=295&bk_ids%5B%5D=296&bk_ids%5B%5D=297&bk_ids%5B%5D=298&bk_ids%5B%5D=300&bk_ids%5B%5D=301&bk_ids%5B%5D=302&bk_ids%5B%5D=303&bk_ids%5B%5D=304&bk_ids%5B%5D=305&bk_ids%5B%5D=306&bk_ids%5B%5D=307&bk_ids%5B%5D=308&bk_ids%5B%5D=309&bk_ids%5B%5D=310&bk_ids%5B%5D=311&bk_ids%5B%5D=312&bk_ids%5B%5D=313&bk_ids%5B%5D=314&bk_ids%5B%5D=315&bk_ids%5B%5D=316&bk_ids%5B%5D=317&bk_ids%5B%5D=318&bk_ids%5B%5D=319&bk_ids%5B%5D=320&bk_ids%5B%5D=321&bk_ids%5B%5D=322&bk_ids%5B%5D=323&bk_ids%5B%5D=324&bk_ids%5B%5D=325&bk_ids%5B%5D=326&bk_ids%5B%5D=327&bk_ids%5B%5D=328&bk_ids%5B%5D=329&bk_ids%5B%5D=330&bk_ids%5B%5D=331&bk_ids%5B%5D=332&bk_ids%5B%5D=333&bk_ids%5B%5D=334&bk_ids%5B%5D=335&bk_ids%5B%5D=336&bk_ids%5B%5D=337&bk_ids%5B%5D=338&bk_ids%5B%5D=339&bk_ids%5B%5D=340&bk_ids%5B%5D=341&bk_ids%5B%5D=342&bk_ids%5B%5D=343&bk_ids%5B%5D=344&bk_ids%5B%5D=345&bk_ids%5B%5D=346&bk_ids%5B%5D=347&bk_ids%5B%5D=350&bk_ids%5B%5D=351&bk_ids%5B%5D=352&bk_ids%5B%5D=353&bk_ids%5B%5D=354&bk_ids%5B%5D=355&bk_ids%5B%5D=356&bk_ids%5B%5D=357&bk_ids%5B%5D=358&bk_ids%5B%5D=359&bk_ids%5B%5D=360&bk_ids%5B%5D=400&bk_ids%5B%5D=401&bk_ids%5B%5D=402&bk_ids%5B%5D=403&bk_ids%5B%5D=404&bk_ids%5B%5D=405&bk_ids%5B%5D=407&bk_ids%5B%5D=408&bk_ids%5B%5D=409&bk_ids%5B%5D=410&bk_ids%5B%5D=411&bk_ids%5B%5D=412&bk_ids%5B%5D=413&bk_ids%5B%5D=414&bk_ids%5B%5D=415&bk_ids%5B%5D=416&bk_ids%5B%5D=417&bk_ids%5B%5D=418&bk_ids%5B%5D=419&bk_ids%5B%5D=420&bk_ids%5B%5D=421&bk_ids%5B%5D=422&bk_ids%5B%5D=423&bk_ids%5B%5D=424&bk_ids%5B%5D=425&bk_ids%5B%5D=426&bk_ids%5B%5D=427&bk_ids%5B%5D=428&bk_ids%5B%5D=429&bk_ids%5B%5D=430&bk_ids%5B%5D=431&bk_ids%5B%5D=432&bk_ids%5B%5D=433&bk_ids%5B%5D=434&bk_ids%5B%5D=435&bk_ids%5B%5D=436&bk_ids%5B%5D=437&bk_ids%5B%5D=438&bk_ids%5B%5D=439&bk_ids%5B%5D=440&bk_ids%5B%5D=441&bk_ids%5B%5D=442&bk_ids%5B%5D=443&bk_ids%5B%5D=444&bk_ids%5B%5D=445&bk_ids%5B%5D=446&bk_ids%5B%5D=447&bk_ids%5B%5D=448&bk_ids%5B%5D=449&bk_ids%5B%5D=450&bk_ids%5B%5D=451&bk_ids%5B%5D=452&bk_ids%5B%5D=453&bk_ids%5B%5D=454&bk_ids%5B%5D=455&bk_ids%5B%5D=456&bk_ids%5B%5D=457&bk_ids%5B%5D=458&bk_ids%5B%5D=459&bk_ids%5B%5D=460&bk_ids%5B%5D=461&bk_ids%5B%5D=463&bk_ids%5B%5D=464&bk_ids%5B%5D=465&bk_ids%5B%5D=466&bk_ids%5B%5D=467&bk_ids%5B%5D=468&bk_ids%5B%5D=470&bk_ids%5B%5D=471&bk_ids%5B%5D=472&bk_ids%5B%5D=473&bk_ids%5B%5D=474&bk_ids%5B%5D=475&bk_ids%5B%5D=476&bk_ids%5B%5D=477&bk_ids%5B%5D=478&bk_ids%5B%5D=479&bk_ids%5B%5D=480&bk_ids%5B%5D=481&bk_ids%5B%5D=482&bk_ids%5B%5D=483&bk_ids%5B%5D=484&bk_ids%5B%5D=485&bk_ids%5B%5D=486&bk_ids%5B%5D=487&bk_ids%5B%5D=488&bk_ids%5B%5D=489&bk_ids%5B%5D=490&bk_ids%5B%5D=491&bk_ids%5B%5D=492&bk_ids%5B%5D=493&bk_ids%5B%5D=494&bk_ids%5B%5D=495&bk_ids%5B%5D=496&bk_ids%5B%5D=497&bk_ids%5B%5D=498&bk_ids%5B%5D=499&bk_ids%5B%5D=500&bk_ids%5B%5D=501&bk_ids%5B%5D=502&bk_ids%5B%5D=503&bk_ids%5B%5D=504&bk_ids%5B%5D=505&bk_ids%5B%5D=506&bk_ids%5B%5D=507&bk_ids%5B%5D=508&bk_ids%5B%5D=509&bk_ids%5B%5D=510&bk_ids%5B%5D=511&bk_ids%5B%5D=512&bk_ids%5B%5D=513&bk_ids%5B%5D=514&bk_ids%5B%5D=515&bk_ids%5B%5D=516&bk_ids%5B%5D=517&bk_ids%5B%5D=518&bk_ids%5B%5D=519&bk_ids%5B%5D=600&bk_ids%5B%5D=601&bk_ids%5B%5D=602&bk_ids%5B%5D=603&bk_ids%5B%5D=604&bk_ids%5B%5D=605&bk_ids%5B%5D=606&bk_ids%5B%5D=607&bk_ids%5B%5D=608&bk_ids%5B%5D=609&bk_ids%5B%5D=610&bk_ids%5B%5D=611&bk_ids%5B%5D=612&bk_ids%5B%5D=613&bk_ids%5B%5D=614&bk_ids%5B%5D=615&bk_ids%5B%5D=616&bk_ids%5B%5D=617&bk_ids%5B%5D=618&bk_ids%5B%5D=619&bk_ids%5B%5D=700&bk_ids%5B%5D=701&bk_ids%5B%5D=702&bk_ids%5B%5D=703";

/**
 * Common HTTP headers for BetBurger API requests
 */
const COMMON_HEADERS = {
  accept: "application/json, text/plain, */*",
  "accept-language": "en-GB,en-US;q=0.9,en;q=0.8",
  "content-type": "application/x-www-form-urlencoded; charset=UTF-8",
  origin: "https://www.betburger.com",
  priority: "u=1, i",
  referer: "https://www.betburger.com/",
  "sec-ch-ua": '"Google Chrome";v="142", "Chromium";v="142", "Not_A Brand";v="99"',
  "sec-ch-ua-mobile": "?0",
  "sec-ch-ua-platform": '"Windows"',
  "sec-fetch-dest": "empty",
  "sec-fetch-mode": "cors",
  "sec-fetch-site": "same-site",
  "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36"
};

// ============================================================================
// CORE FETCHING FUNCTIONS
// ============================================================================

/**
 * Fetch valuebets from BetBurger API
 * @param {string} accessToken - BetBurger API access token
 * @returns {Promise<Object|null>} Valuebet data with processed bets
 */
export async function fetchValuebets(accessToken) {
  const url = `${API_ENDPOINTS.valuebet}?access_token=${accessToken}&locale=en`;

  try {
    const response = await httpClient.post(url, VALUEBET_SEARCH_BODY, {
      headers: COMMON_HEADERS,
    });

    const betsCount = response.data?.bets?.length || 0;
    console.log(`  Found ${betsCount} valuebets`);

    // Process valuebets: combine source.value_bets with bets array
    if (response.data?.source?.value_bets && response.data?.bets) {
      const valueBetsFromSource = response.data.source.value_bets;
      const allBets = response.data.bets;

      console.log(`  Value bets from source: ${valueBetsFromSource.length}`);

      // Build fast lookup map for bets by id (O(1) access)
      const betsById = new Map(allBets.map((bet) => [bet.id, bet]));

      // Combine value bets with full bet data
      const combinedBets = valueBetsFromSource
        .map((valueBet) => {
          const matchingBet = betsById.get(valueBet.bet_id);
          if (matchingBet) {
            return {
              ...matchingBet,
              bet_type: 'valuebet', // Mark as valuebet
              value_bet_percent: valueBet.percent,
              value_bet_avg_koef: valueBet.avg_koef,
            };
          }
          return null;
        })
        .filter((bet) => bet !== null);

      console.log(`  Processed bets: ${combinedBets.length}`);
      console.log();

      response.data.bets = combinedBets;
      response.data.total = combinedBets.length;
    }

    return response.data;
  } catch (error) {
    console.error(`✗ Failed to fetch valuebets:`, error.message);
    if (error.response) {
      console.error(`  Status: ${error.response.status}`);
      console.error(`  Data:`, error.response.data);
    }
    return null;
  }
}

/**
 * Fetch surebets (arbitrage bets) from BetBurger API
 * @param {string} accessToken - BetBurger API access token
 * @returns {Promise<Object|null>} Surebet data with processed bets
 */
export async function fetchSurebets(accessToken) {
  const url = `${API_ENDPOINTS.surebet}?access_token=${accessToken}&locale=en`;

  try {
    const response = await httpClient.post(url, SUREBET_SEARCH_BODY, {
      headers: COMMON_HEADERS,
    });

    const betsCount = response.data?.bets?.length || 0;
    const arbsCount = response.data?.arbs?.length || 0;
    console.log(`  Found ${betsCount} bets and ${arbsCount} surebets`);

    // Process surebets: extract ONLY 10bet bets from arbitrage opportunities
    if (response.data?.arbs && response.data?.bets) {
      const arbs = response.data.arbs;
      const allBets = response.data.bets;

      // Build fast lookup map for bets by id
      const betsById = new Map(allBets.map((bet) => [bet.id, bet]));

      // Extract only 10bet bets from surebets (for placing on 10bet)
      const surebets = [];
      const processedBetIds = new Set(); // Avoid duplicates
      
      arbs.forEach((arb) => {
        // Get all bet IDs from the arbitrage opportunity
        const betIds = [arb.bet1_id, arb.bet2_id, arb.bet3_id].filter(id => id);
        
        betIds.forEach(betId => {
          const bet = betsById.get(betId);
          // Only include 10bet bets and avoid duplicates
          if (bet && bet.bookmaker_id === 24 && !processedBetIds.has(betId)) {
            processedBetIds.add(betId);
            surebets.push({
              ...bet,
              bet_type: 'surebet', // Mark as surebet
              arb_percent: arb.percent,
              arb_id: arb.id,
              arb_event_name: arb.event_name,
            });
          }
        });
      });

      console.log(`  Total arbs: ${arbs.length}`);
      console.log(`  10bet surebets extracted: ${surebets.length}`);
      console.log();

      response.data.bets = surebets;
      response.data.total = surebets.length;
    }

    return response.data;
  } catch (error) {
    console.error(`✗ Failed to fetch surebets:`, error.message);
    if (error.response) {
      console.error(`  Status: ${error.response.status}`);
      console.error(`  Data:`, error.response.data);
    }
    return null;
  }
}

/**
 * Fetch bets based on enabled bet types
 * @param {string} accessToken - BetBurger API access token
 * @param {Object} options - Fetch options
 * @param {boolean} options.enableValuebet - Whether to fetch valuebets
 * @param {boolean} options.enableSurebet - Whether to fetch surebets
 * @returns {Promise<Object>} Combined bet data
 */
export async function fetchBets(accessToken, options = {}) {
  const { enableValuebet = true, enableSurebet = false } = options;
  
  const promises = [];
  
  if (enableValuebet) {
    console.log('📊 Fetching valuebets...');
    promises.push(fetchValuebets(accessToken));
  }
  
  if (enableSurebet) {
    console.log('🎯 Fetching surebets...');
    promises.push(fetchSurebets(accessToken));
  }
  
  if (promises.length === 0) {
    console.log('⚠ No bet types enabled');
    return { bets: [], total: 0 };
  }
  
  const results = await Promise.all(promises);
  
  // Combine all bets from different sources
  const allBets = [];
  results.forEach(result => {
    if (result && result.bets) {
      allBets.push(...result.bets);
    }
  });
  
  console.log(`✓ Total bets fetched: ${allBets.length}`);
  
  return {
    bets: allBets,
    total: allBets.length,
    total_by_filter: allBets.length,
  };
}

// ============================================================================
// DATA PERSISTENCE FUNCTIONS
// ============================================================================

/**
 * Save bets data to JSON file
 * @param {Object} data - Bet data to save
 * @param {string} filename - Target filename
 */
export async function saveBetsData(data, filename) {
  try {
    await fs.writeFile(filename, JSON.stringify(data, null, 2));
  } catch (error) {
    console.error(`✗ Failed to save bets data to ${filename}:`, error.message);
  }
}

/**
 * Export bets to Excel file with bet type column
 * @param {Array} bets - Array of bets to export
 * @param {string} filename - Target Excel filename
 */
export async function exportBetsToExcel(bets, filename) {
  try {
    // Prepare data for Excel
    const excelData = bets.map(bet => ({
      'Bet Type': bet.bet_type || 'unknown',
      'Event': bet.event_name || '',
      'League': bet.league_name || bet.league || '',
      'Home': bet.home || bet.team1_name || '',
      'Away': bet.away || bet.team2_name || '',
      'Odds': bet.koef || '',
      'Bookmaker ID': bet.bookmaker_id || '',
      'Started At': bet.started_at ? new Date(bet.started_at * 1000).toLocaleString() : '',
      'Value %': bet.value_bet_percent || '',
      'Arb %': bet.arb_percent || '',
      'Direct Link': bet.direct_link || '',
      'Raw ID': bet.raw_id || '',
    }));
    
    // Create worksheet
    const worksheet = xlsx.utils.json_to_sheet(excelData);
    
    // Create workbook
    const workbook = xlsx.utils.book_new();
    xlsx.utils.book_append_sheet(workbook, worksheet, 'Bets');
    
    // Write to file
    xlsx.writeFile(workbook, filename);
    
    console.log(`✓ Exported ${bets.length} bets to ${filename}`);
  } catch (error) {
    console.error(`✗ Failed to export bets to Excel:`, error.message);
  }
}

// ============================================================================
// LEGACY COMPATIBILITY
// ============================================================================

/**
 * Legacy function name for backward compatibility
 * @deprecated Use saveBetsData instead
 */
export async function saveValuebets(data, filename) {
  return saveBetsData(data, filename);
}

// ============================================================================
// EXPORTS
// ============================================================================

export default {
  fetchValuebets,
  fetchSurebets,
  fetchBets,
  saveBetsData,
  saveValuebets, // legacy
  exportBetsToExcel,
};
