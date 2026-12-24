import type { ItemCategory, ItineraryItem, Trip } from '../types';

export interface TransitHub {
  code?: string;
  name: string;
  city: string;
  country: string;
  kind: 'airport' | 'train' | 'bus';
  address: string;
  lat: number;
  lng: number;
  tz?: string; // IANA timezone (e.g. America/Los_Angeles)
  aliases?: string[];
}

export const AIRPORTS: TransitHub[] = [
  // United States — West & Pacific
  { code: 'PDX', name: 'Portland International Airport', city: 'Portland', country: 'USA', kind: 'airport', address: '7000 NE Airport Way, Portland, OR 97218', lat: 45.5898, lng: -122.5951, tz: 'America/Los_Angeles' },
  { code: 'SEA', name: 'Seattle-Tacoma International Airport', city: 'Seattle', country: 'USA', kind: 'airport', address: '17801 International Blvd, SeaTac, WA 98158', lat: 47.4502, lng: -122.3088, tz: 'America/Los_Angeles', aliases: ['Sea-Tac', 'Tacoma'] },
  { code: 'PAE', name: 'Seattle Paine Field International Airport', city: 'Seattle', country: 'USA', kind: 'airport', address: '3220 100th St SW, Everett, WA 98204', lat: 47.9063, lng: -122.2816, tz: 'America/Los_Angeles', aliases: ['Everett'] },
  { code: 'SFO', name: 'San Francisco International Airport', city: 'San Francisco', country: 'USA', kind: 'airport', address: 'San Francisco, CA 94128', lat: 37.6213, lng: -122.3790, tz: 'America/Los_Angeles', aliases: ['Bay Area'] },
  { code: 'OAK', name: 'Oakland International Airport', city: 'San Francisco', country: 'USA', kind: 'airport', address: '1 Airport Dr, Oakland, CA 94621', lat: 37.7126, lng: -122.2197, tz: 'America/Los_Angeles', aliases: ['Oakland', 'Bay Area'] },
  { code: 'SJC', name: 'San Jose Mineta International Airport', city: 'San Jose', country: 'USA', kind: 'airport', address: '1701 Airport Blvd, San Jose, CA 95110', lat: 37.3639, lng: -121.9289, tz: 'America/Los_Angeles', aliases: ['San Francisco', 'Bay Area'] },
  { code: 'LAX', name: 'Los Angeles International Airport', city: 'Los Angeles', country: 'USA', kind: 'airport', address: '1 World Way, Los Angeles, CA 90045', lat: 33.9416, lng: -118.4085, tz: 'America/Los_Angeles', aliases: ['LA'] },
  { code: 'BUR', name: 'Hollywood Burbank Airport', city: 'Los Angeles', country: 'USA', kind: 'airport', address: '2627 N Hollywood Way, Burbank, CA 91505', lat: 34.2007, lng: -118.3587, tz: 'America/Los_Angeles', aliases: ['Burbank', 'LA'] },
  { code: 'SNA', name: 'John Wayne Airport', city: 'Los Angeles', country: 'USA', kind: 'airport', address: '18601 Airport Way, Santa Ana, CA 92707', lat: 33.6757, lng: -117.8682, tz: 'America/Los_Angeles', aliases: ['Orange County', 'Santa Ana'] },
  { code: 'LGB', name: 'Long Beach Airport', city: 'Los Angeles', country: 'USA', kind: 'airport', address: '4100 Donald Douglas Dr, Long Beach, CA 90808', lat: 33.8177, lng: -118.1516, tz: 'America/Los_Angeles', aliases: ['Long Beach'] },
  { code: 'SAN', name: 'San Diego International Airport', city: 'San Diego', country: 'USA', kind: 'airport', address: '3225 N Harbor Dr, San Diego, CA 92101', lat: 32.7338, lng: -117.1933, tz: 'America/Los_Angeles' },
  { code: 'LAS', name: 'Harry Reid International Airport', city: 'Las Vegas', country: 'USA', kind: 'airport', address: '5757 Wayne Newton Blvd, Las Vegas, NV 89119', lat: 36.0840, lng: -115.1537, tz: 'America/Los_Angeles' },
  { code: 'PHX', name: 'Phoenix Sky Harbor International Airport', city: 'Phoenix', country: 'USA', kind: 'airport', address: '3400 E Sky Harbor Blvd, Phoenix, AZ 85034', lat: 33.4373, lng: -112.0078, tz: 'America/Phoenix' },
  { code: 'SLC', name: 'Salt Lake City International Airport', city: 'Salt Lake City', country: 'USA', kind: 'airport', address: '3920 W Terminal Dr, Salt Lake City, UT 84122', lat: 40.7899, lng: -111.9791, tz: 'America/Denver' },
  { code: 'DEN', name: 'Denver International Airport', city: 'Denver', country: 'USA', kind: 'airport', address: '8500 Peña Blvd, Denver, CO 80249', lat: 39.8561, lng: -104.6737, tz: 'America/Denver' },
  { code: 'ANC', name: 'Ted Stevens Anchorage International Airport', city: 'Anchorage', country: 'USA', kind: 'airport', address: '5000 W International Airport Rd, Anchorage, AK 99502', lat: 61.1743, lng: -149.9982, tz: 'America/Anchorage' },
  { code: 'HNL', name: 'Daniel K. Inouye International Airport', city: 'Honolulu', country: 'USA', kind: 'airport', address: '300 Rodgers Blvd, Honolulu, HI 96819', lat: 21.3187, lng: -157.9225, tz: 'Pacific/Honolulu', aliases: ['Hawaii', 'Oahu'] },
  { code: 'OGG', name: 'Kahului Airport', city: 'Maui', country: 'USA', kind: 'airport', address: '1 Keolani Pl, Kahului, HI 96732', lat: 20.8986, lng: -156.4305, tz: 'Pacific/Honolulu', aliases: ['Hawaii'] },
  { code: 'BOI', name: 'Boise Airport', city: 'Boise', country: 'USA', kind: 'airport', address: '3201 W Airport Way, Boise, ID 83705', lat: 43.5644, lng: -116.2228, tz: 'America/Boise' },
  { code: 'SMF', name: 'Sacramento International Airport', city: 'Sacramento', country: 'USA', kind: 'airport', address: '6900 Airport Blvd, Sacramento, CA 95837', lat: 38.6957, lng: -121.5908, tz: 'America/Los_Angeles' },

  // United States — Midwest & South
  { code: 'ORD', name: "Chicago O'Hare International Airport", city: 'Chicago', country: 'USA', kind: 'airport', address: '10000 W Balmoral Ave, Chicago, IL 60666', lat: 41.9742, lng: -87.9073, tz: 'America/Chicago', aliases: ['OHare', "O'Hare", 'Wisconsin'] },
  { code: 'MDW', name: 'Chicago Midway International Airport', city: 'Chicago', country: 'USA', kind: 'airport', address: '5700 S Cicero Ave, Chicago, IL 60638', lat: 41.7868, lng: -87.7522, tz: 'America/Chicago', aliases: ['Midway'] },
  { code: 'MKE', name: 'Milwaukee Mitchell International Airport', city: 'Milwaukee', country: 'USA', kind: 'airport', address: '5300 S Howell Ave, Milwaukee, WI 53207', lat: 42.9472, lng: -87.8966, tz: 'America/Chicago', aliases: ['Wisconsin'] },
  { code: 'MSN', name: 'Dane County Regional Airport', city: 'Madison', country: 'USA', kind: 'airport', address: '4000 International Ln, Madison, WI 53704', lat: 43.1399, lng: -89.3375, tz: 'America/Chicago', aliases: ['Wisconsin'] },
  { code: 'MSP', name: 'Minneapolis-Saint Paul International Airport', city: 'Minneapolis', country: 'USA', kind: 'airport', address: '4300 Glumack Dr, St Paul, MN 55111', lat: 44.8848, lng: -93.2223, tz: 'America/Chicago', aliases: ['Saint Paul'] },
  { code: 'DTW', name: 'Detroit Metropolitan Airport', city: 'Detroit', country: 'USA', kind: 'airport', address: '11050 Rogell Dr, Detroit, MI 48242', lat: 42.2162, lng: -83.3554, tz: 'America/Detroit' },
  { code: 'STL', name: 'St. Louis Lambert International Airport', city: 'St. Louis', country: 'USA', kind: 'airport', address: '10701 Lambert International Blvd, St. Louis, MO 63145', lat: 38.7487, lng: -90.3700, tz: 'America/Chicago' },
  { code: 'MCI', name: 'Kansas City International Airport', city: 'Kansas City', country: 'USA', kind: 'airport', address: '1 International Sq, Kansas City, MO 64153', lat: 39.2976, lng: -94.7139, tz: 'America/Chicago' },
  { code: 'DFW', name: 'Dallas/Fort Worth International Airport', city: 'Dallas', country: 'USA', kind: 'airport', address: '2400 Aviation Dr, DFW Airport, TX 75261', lat: 32.8998, lng: -97.0403, tz: 'America/Chicago', aliases: ['Fort Worth'] },
  { code: 'DAL', name: 'Dallas Love Field', city: 'Dallas', country: 'USA', kind: 'airport', address: '8008 Herb Kelleher Way, Dallas, TX 75235', lat: 32.8471, lng: -96.8518, tz: 'America/Chicago' },
  { code: 'IAH', name: 'George Bush Intercontinental Airport', city: 'Houston', country: 'USA', kind: 'airport', address: '2800 N Terminal Rd, Houston, TX 77032', lat: 29.9902, lng: -95.3368, tz: 'America/Chicago' },
  { code: 'HOU', name: 'William P. Hobby Airport', city: 'Houston', country: 'USA', kind: 'airport', address: '7800 Airport Blvd, Houston, TX 77061', lat: 29.6454, lng: -95.2789, tz: 'America/Chicago' },
  { code: 'AUS', name: 'Austin-Bergstrom International Airport', city: 'Austin', country: 'USA', kind: 'airport', address: '3600 Presidential Blvd, Austin, TX 78719', lat: 30.1975, lng: -97.6664, tz: 'America/Chicago' },
  { code: 'MSY', name: 'Louis Armstrong New Orleans International Airport', city: 'New Orleans', country: 'USA', kind: 'airport', address: '1 Terminal Dr, Kenner, LA 70062', lat: 29.9934, lng: -90.2580, tz: 'America/Chicago' },
  { code: 'BNA', name: 'Nashville International Airport', city: 'Nashville', country: 'USA', kind: 'airport', address: '1 Terminal Dr, Nashville, TN 37214', lat: 36.1263, lng: -86.6774, tz: 'America/Chicago' },
  { code: 'ATL', name: 'Hartsfield-Jackson Atlanta International Airport', city: 'Atlanta', country: 'USA', kind: 'airport', address: '6000 N Terminal Pkwy, Atlanta, GA 30320', lat: 33.6407, lng: -84.4277, tz: 'America/New_York' },
  { code: 'MIA', name: 'Miami International Airport', city: 'Miami', country: 'USA', kind: 'airport', address: '2100 NW 42nd Ave, Miami, FL 33142', lat: 25.7959, lng: -80.2870, tz: 'America/New_York' },
  { code: 'FLL', name: 'Fort Lauderdale-Hollywood International Airport', city: 'Miami', country: 'USA', kind: 'airport', address: '100 Terminal Dr, Fort Lauderdale, FL 33315', lat: 26.0742, lng: -80.1506, tz: 'America/New_York', aliases: ['Fort Lauderdale'] },
  { code: 'MCO', name: 'Orlando International Airport', city: 'Orlando', country: 'USA', kind: 'airport', address: '1 Jeff Fuqua Blvd, Orlando, FL 32827', lat: 28.4312, lng: -81.3081, tz: 'America/New_York' },
  { code: 'CLT', name: 'Charlotte Douglas International Airport', city: 'Charlotte', country: 'USA', kind: 'airport', address: '5501 Josh Birmingham Pkwy, Charlotte, NC 28208', lat: 35.2144, lng: -80.9473, tz: 'America/New_York' },

  // United States — East Coast
  { code: 'JFK', name: 'John F. Kennedy International Airport', city: 'New York', country: 'USA', kind: 'airport', address: 'Queens, NY 11430', lat: 40.6413, lng: -73.7781, tz: 'America/New_York', aliases: ['NYC'] },
  { code: 'LGA', name: 'LaGuardia Airport', city: 'New York', country: 'USA', kind: 'airport', address: 'Queens, NY 11371', lat: 40.7769, lng: -73.8740, tz: 'America/New_York', aliases: ['NYC'] },
  { code: 'EWR', name: 'Newark Liberty International Airport', city: 'New York', country: 'USA', kind: 'airport', address: '3 Brewster Rd, Newark, NJ 07114', lat: 40.6895, lng: -74.1745, tz: 'America/New_York', aliases: ['Newark', 'NYC'] },
  { code: 'BOS', name: 'Boston Logan International Airport', city: 'Boston', country: 'USA', kind: 'airport', address: '1 Harborside Dr, Boston, MA 02128', lat: 42.3656, lng: -71.0096, tz: 'America/New_York' },
  { code: 'PHL', name: 'Philadelphia International Airport', city: 'Philadelphia', country: 'USA', kind: 'airport', address: '8000 Essington Ave, Philadelphia, PA 19153', lat: 39.8744, lng: -75.2424, tz: 'America/New_York' },
  { code: 'DCA', name: 'Ronald Reagan Washington National Airport', city: 'Washington, D.C.', country: 'USA', kind: 'airport', address: '2401 Smith Blvd, Arlington, VA 22202', lat: 38.8512, lng: -77.0402, tz: 'America/New_York', aliases: ['Washington', 'DC'] },
  { code: 'IAD', name: 'Washington Dulles International Airport', city: 'Washington, D.C.', country: 'USA', kind: 'airport', address: '1 Saarinen Cir, Dulles, VA 20166', lat: 38.9531, lng: -77.4565, tz: 'America/New_York', aliases: ['Washington', 'DC', 'Dulles'] },
  { code: 'BWI', name: 'Baltimore/Washington International Airport', city: 'Washington, D.C.', country: 'USA', kind: 'airport', address: '7050 Friendship Rd, Baltimore, MD 21240', lat: 39.1774, lng: -76.6684, tz: 'America/New_York', aliases: ['Baltimore', 'Washington', 'DC'] },

  // Canada & Mexico
  { code: 'YVR', name: 'Vancouver International Airport', city: 'Vancouver', country: 'Canada', kind: 'airport', address: '3211 Grant McConachie Way, Richmond, BC', lat: 49.1967, lng: -123.1815, tz: 'America/Vancouver' },
  { code: 'YYZ', name: 'Toronto Pearson International Airport', city: 'Toronto', country: 'Canada', kind: 'airport', address: '6301 Silver Dart Dr, Mississauga, ON', lat: 43.6777, lng: -79.6248, tz: 'America/Toronto' },
  { code: 'YTZ', name: 'Billy Bishop Toronto City Airport', city: 'Toronto', country: 'Canada', kind: 'airport', address: '2 Eireann Quay, Toronto, ON', lat: 43.6285, lng: -79.3962, tz: 'America/Toronto' },
  { code: 'YUL', name: 'Montréal-Trudeau International Airport', city: 'Montreal', country: 'Canada', kind: 'airport', address: '975 Roméo-Vachon Blvd N, Dorval, QC', lat: 45.4706, lng: -73.7408, tz: 'America/Toronto' },
  { code: 'YYC', name: 'Calgary International Airport', city: 'Calgary', country: 'Canada', kind: 'airport', address: '2000 Airport Rd NE, Calgary, AB', lat: 51.1215, lng: -114.0076, tz: 'America/Edmonton' },
  { code: 'MEX', name: 'Mexico City International Airport', city: 'Mexico City', country: 'Mexico', kind: 'airport', address: 'Av. Capitán Carlos León s/n, CDMX', lat: 19.4363, lng: -99.0721, tz: 'America/Mexico_City', aliases: ['CDMX'] },
  { code: 'CUN', name: 'Cancún International Airport', city: 'Cancún', country: 'Mexico', kind: 'airport', address: 'Carretera Cancún-Chetumal Km 22, Cancún', lat: 21.0365, lng: -86.8771, tz: 'America/Cancun', aliases: ['Cancun'] },

  // United Kingdom & Ireland
  { code: 'LHR', name: 'London Heathrow Airport', city: 'London', country: 'UK', kind: 'airport', address: 'Longford TW6, United Kingdom', lat: 51.4700, lng: -0.4543, tz: 'Europe/London', aliases: ['Heathrow'] },
  { code: 'LGW', name: 'London Gatwick Airport', city: 'London', country: 'UK', kind: 'airport', address: 'Horley, Gatwick RH6 0NP, United Kingdom', lat: 51.1537, lng: -0.1821, tz: 'Europe/London', aliases: ['Gatwick'] },
  { code: 'LCY', name: 'London City Airport', city: 'London', country: 'UK', kind: 'airport', address: 'Hartmann Rd, London E16 2PX, United Kingdom', lat: 51.5048, lng: 0.0495, tz: 'Europe/London' },
  { code: 'STN', name: 'London Stansted Airport', city: 'London', country: 'UK', kind: 'airport', address: 'Bassingbourn Rd, Stansted CM24 1QW, UK', lat: 51.8860, lng: 0.2389, tz: 'Europe/London', aliases: ['Stansted'] },
  { code: 'LTN', name: 'London Luton Airport', city: 'London', country: 'UK', kind: 'airport', address: 'Airport Way, Luton LU2 9LY, United Kingdom', lat: 51.8747, lng: -0.3683, tz: 'Europe/London', aliases: ['Luton'] },
  { code: 'MAN', name: 'Manchester Airport', city: 'Manchester', country: 'UK', kind: 'airport', address: 'Manchester M90 1QX, United Kingdom', lat: 53.3588, lng: -2.2727, tz: 'Europe/London' },
  { code: 'EDI', name: 'Edinburgh Airport', city: 'Edinburgh', country: 'UK', kind: 'airport', address: 'Edinburgh EH12 9DN, United Kingdom', lat: 55.9508, lng: -3.3615, tz: 'Europe/London' },
  { code: 'DUB', name: 'Dublin Airport', city: 'Dublin', country: 'Ireland', kind: 'airport', address: 'Dublin, K67 T625, Ireland', lat: 53.4264, lng: -6.2499, tz: 'Europe/Dublin' },

  // Europe
  { code: 'ZRH', name: 'Zurich Airport', city: 'Zurich', country: 'Switzerland', kind: 'airport', address: '8058 Kloten, Switzerland', lat: 47.4647, lng: 8.5492, tz: 'Europe/Zurich', aliases: ['Zürich'] },
  { code: 'GVA', name: 'Geneva Airport', city: 'Geneva', country: 'Switzerland', kind: 'airport', address: 'Route de l’Aéroport 21, 1215 Le Grand-Saconnex', lat: 46.2381, lng: 6.1089, tz: 'Europe/Zurich' },
  { code: 'BSL', name: 'EuroAirport Basel Mulhouse Freiburg', city: 'Basel', country: 'Switzerland', kind: 'airport', address: '68304 Saint-Louis, France', lat: 47.5900, lng: 7.5299, tz: 'Europe/Zurich' },
  { code: 'CDG', name: 'Paris Charles de Gaulle Airport', city: 'Paris', country: 'France', kind: 'airport', address: '95700 Roissy-en-France, France', lat: 49.0097, lng: 2.5479, tz: 'Europe/Paris' },
  { code: 'ORY', name: 'Paris Orly Airport', city: 'Paris', country: 'France', kind: 'airport', address: '94390 Orly, France', lat: 48.7262, lng: 2.3652, tz: 'Europe/Paris' },
  { code: 'AMS', name: 'Amsterdam Airport Schiphol', city: 'Amsterdam', country: 'Netherlands', kind: 'airport', address: 'Evert van de Beekstraat 202, 1118 CP Schiphol', lat: 52.3105, lng: 4.7683, tz: 'Europe/Amsterdam', aliases: ['Schiphol'] },
  { code: 'FRA', name: 'Frankfurt Airport', city: 'Frankfurt', country: 'Germany', kind: 'airport', address: '60549 Frankfurt am Main, Germany', lat: 50.0379, lng: 8.5622, tz: 'Europe/Berlin' },
  { code: 'MUC', name: 'Munich Airport', city: 'Munich', country: 'Germany', kind: 'airport', address: 'Nordallee 25, 85356 München, Germany', lat: 48.3537, lng: 11.7750, tz: 'Europe/Berlin' },
  { code: 'BER', name: 'Berlin Brandenburg Airport', city: 'Berlin', country: 'Germany', kind: 'airport', address: 'Melli-Beese-Ring 1, 12529 Schönefeld, Germany', lat: 52.3667, lng: 13.5033, tz: 'Europe/Berlin' },
  { code: 'MAD', name: 'Adolfo Suárez Madrid-Barajas Airport', city: 'Madrid', country: 'Spain', kind: 'airport', address: 'Av de la Hispanidad, 28042 Madrid, Spain', lat: 40.4983, lng: -3.5676, tz: 'Europe/Madrid' },
  { code: 'BCN', name: 'Josep Tarradellas Barcelona-El Prat Airport', city: 'Barcelona', country: 'Spain', kind: 'airport', address: '08820 El Prat de Llobregat, Barcelona, Spain', lat: 41.2974, lng: 2.0833, tz: 'Europe/Madrid' },
  { code: 'LIS', name: 'Lisbon Humberto Delgado Airport', city: 'Lisbon', country: 'Portugal', kind: 'airport', address: 'Alameda das Comunidades Portuguesas, 1700-111 Lisboa', lat: 38.7742, lng: -9.1342, tz: 'Europe/Lisbon' },
  { code: 'OPO', name: 'Porto Francisco Sá Carneiro Airport', city: 'Porto', country: 'Portugal', kind: 'airport', address: '4470-558 Maia, Portugal', lat: 41.2481, lng: -8.6814, tz: 'Europe/Lisbon' },
  { code: 'FCO', name: 'Rome Fiumicino Leonardo da Vinci Airport', city: 'Rome', country: 'Italy', kind: 'airport', address: 'Via dell’Aeroporto di Fiumicino, 00054 Fiumicino', lat: 41.8003, lng: 12.2389, tz: 'Europe/Rome', aliases: ['Fiumicino'] },
  { code: 'MXP', name: 'Milan Malpensa Airport', city: 'Milan', country: 'Italy', kind: 'airport', address: '21010 Ferno VA, Italy', lat: 45.6301, lng: 8.7255, tz: 'Europe/Rome', aliases: ['Malpensa'] },
  { code: 'LIN', name: 'Milan Linate Airport', city: 'Milan', country: 'Italy', kind: 'airport', address: 'Viale Enrico Forlanini, 20054 Segrate MI, Italy', lat: 45.4451, lng: 9.2767, tz: 'Europe/Rome' },
  { code: 'VCE', name: 'Venice Marco Polo Airport', city: 'Venice', country: 'Italy', kind: 'airport', address: 'Viale Galileo Galilei 30, 30173 Venezia', lat: 45.5053, lng: 12.3519, tz: 'Europe/Rome' },
  { code: 'FLR', name: 'Florence Peretola Airport', city: 'Florence', country: 'Italy', kind: 'airport', address: 'Via del Termine 11, 50127 Firenze', lat: 43.8100, lng: 11.2051, tz: 'Europe/Rome' },
  { code: 'VIE', name: 'Vienna International Airport', city: 'Vienna', country: 'Austria', kind: 'airport', address: '1300 Schwechat, Austria', lat: 48.1103, lng: 16.5697, tz: 'Europe/Vienna' },
  { code: 'PRG', name: 'Václav Havel Airport Prague', city: 'Prague', country: 'Czechia', kind: 'airport', address: 'Aviatická, 161 00 Praha 6, Czechia', lat: 50.1008, lng: 14.2600, tz: 'Europe/Prague' },
  { code: 'CPH', name: 'Copenhagen Airport', city: 'Copenhagen', country: 'Denmark', kind: 'airport', address: 'Lufthavnsboulevarden 6, 2770 Kastrup', lat: 55.6180, lng: 12.6508, tz: 'Europe/Copenhagen' },
  { code: 'ARN', name: 'Stockholm Arlanda Airport', city: 'Stockholm', country: 'Sweden', kind: 'airport', address: '190 45 Stockholm-Arlanda, Sweden', lat: 59.6519, lng: 17.9186, tz: 'Europe/Stockholm' },
  { code: 'OSL', name: 'Oslo Gardermoen Airport', city: 'Oslo', country: 'Norway', kind: 'airport', address: 'Edvard Munchs veg, 2061 Gardermoen', lat: 60.1976, lng: 11.1004, tz: 'Europe/Oslo' },
  { code: 'KEF', name: 'Keflavík International Airport', city: 'Reykjavik', country: 'Iceland', kind: 'airport', address: '235 Keflavíkurflugvöllur, Iceland', lat: 63.9850, lng: -22.6056, tz: 'Atlantic/Reykjavik' },
  { code: 'ATH', name: 'Athens International Airport', city: 'Athens', country: 'Greece', kind: 'airport', address: 'Attiki Odos, Spata 190 04, Greece', lat: 37.9364, lng: 23.9445, tz: 'Europe/Athens' },
  { code: 'IST', name: 'Istanbul Airport', city: 'Istanbul', country: 'Turkey', kind: 'airport', address: 'Tayakadın, Terminal Caddesi No:1, 34283 Arnavutköy', lat: 41.2753, lng: 28.7519, tz: 'Europe/Istanbul' },
  { code: 'BRU', name: 'Brussels Airport', city: 'Brussels', country: 'Belgium', kind: 'airport', address: 'Leopoldlaan, 1930 Zaventem, Belgium', lat: 50.9010, lng: 4.4856, tz: 'Europe/Brussels' },

  // Asia, Middle East & Oceania
  { code: 'HND', name: 'Tokyo Haneda Airport', city: 'Tokyo', country: 'Japan', kind: 'airport', address: 'Hanedakuko, Ota City, Tokyo 144-0041, Japan', lat: 35.5494, lng: 139.7798, tz: 'Asia/Tokyo', aliases: ['Haneda'] },
  { code: 'NRT', name: 'Tokyo Narita International Airport', city: 'Tokyo', country: 'Japan', kind: 'airport', address: '1-1 Furugome, Narita, Chiba 282-0004, Japan', lat: 35.7720, lng: 140.3929, tz: 'Asia/Tokyo', aliases: ['Narita'] },
  { code: 'KIX', name: 'Kansai International Airport', city: 'Osaka', country: 'Japan', kind: 'airport', address: '1 Senshukukokita, Izumisano, Osaka, Japan', lat: 34.4347, lng: 135.2441, tz: 'Asia/Tokyo', aliases: ['Kyoto', 'Kansai'] },
  { code: 'ITM', name: 'Osaka International Airport (Itami)', city: 'Osaka', country: 'Japan', kind: 'airport', address: '3-555 Hotarugaike Nishimachi, Toyonaka, Osaka', lat: 34.7855, lng: 135.4382, tz: 'Asia/Tokyo', aliases: ['Kyoto', 'Itami'] },
  { code: 'ICN', name: 'Incheon International Airport', city: 'Seoul', country: 'South Korea', kind: 'airport', address: '272 Gonghang-ro, Jung-gu, Incheon', lat: 37.4602, lng: 126.4407, tz: 'Asia/Seoul' },
  { code: 'GMP', name: 'Gimpo International Airport', city: 'Seoul', country: 'South Korea', kind: 'airport', address: '112 Haneul-gil, Gangseo-gu, Seoul', lat: 37.5587, lng: 126.7945, tz: 'Asia/Seoul' },
  { code: 'HKG', name: 'Hong Kong International Airport', city: 'Hong Kong', country: 'Hong Kong', kind: 'airport', address: '1 Sky Plaza Rd, Chek Lap Kok, Hong Kong', lat: 22.3080, lng: 113.9185, tz: 'Asia/Hong_Kong' },
  { code: 'TPE', name: 'Taiwan Taoyuan International Airport', city: 'Taipei', country: 'Taiwan', kind: 'airport', address: 'No. 9, Hangzhan S Rd, Dayuan District, Taoyuan', lat: 25.0797, lng: 121.2342, tz: 'Asia/Taipei' },
  { code: 'SIN', name: 'Singapore Changi Airport', city: 'Singapore', country: 'Singapore', kind: 'airport', address: 'Airport Blvd, Singapore 819643', lat: 1.3644, lng: 103.9915, tz: 'Asia/Singapore', aliases: ['Changi'] },
  { code: 'BKK', name: 'Suvarnabhumi Airport', city: 'Bangkok', country: 'Thailand', kind: 'airport', address: '999 Nong Prue, Bang Phli, Samut Prakan 10540', lat: 13.6900, lng: 100.7501, tz: 'Asia/Bangkok' },
  { code: 'DXB', name: 'Dubai International Airport', city: 'Dubai', country: 'UAE', kind: 'airport', address: 'Dubai, United Arab Emirates', lat: 25.2532, lng: 55.3657, tz: 'Asia/Dubai' },
  { code: 'DOH', name: 'Hamad International Airport', city: 'Doha', country: 'Qatar', kind: 'airport', address: 'Doha, Qatar', lat: 25.2731, lng: 51.6081, tz: 'Asia/Qatar' },
  { code: 'SYD', name: 'Sydney Kingsford Smith Airport', city: 'Sydney', country: 'Australia', kind: 'airport', address: 'Mascot NSW 2020, Australia', lat: -33.9399, lng: 151.1753, tz: 'Australia/Sydney' },
  { code: 'MEL', name: 'Melbourne Airport', city: 'Melbourne', country: 'Australia', kind: 'airport', address: 'Departure Dr, Melbourne Airport VIC 3045', lat: -37.6690, lng: 144.8410, tz: 'Australia/Melbourne' },
  { code: 'AKL', name: 'Auckland Airport', city: 'Auckland', country: 'New Zealand', kind: 'airport', address: 'Ray Emery Dr, Māngere, Auckland 2022', lat: -37.0082, lng: 174.7850, tz: 'Pacific/Auckland' },
];

export const RAIL_AND_BUS_HUBS: TransitHub[] = [
  // Europe Rail & Coach
  { code: 'STP', name: 'London St Pancras International', city: 'London', country: 'UK', kind: 'train', address: 'Euston Rd, London N1C 4QP, UK', lat: 51.5319, lng: -0.1263, tz: 'Europe/London', aliases: ['Eurostar'] },
  { code: 'PAD', name: 'London Paddington Station', city: 'London', country: 'UK', kind: 'train', address: 'Praed St, London W2 1HQ, UK', lat: 51.5154, lng: -0.1755, tz: 'Europe/London' },
  { code: 'KGX', name: "London King's Cross Station", city: 'London', country: 'UK', kind: 'train', address: 'Euston Rd, London N1 9AL, UK', lat: 51.5320, lng: -0.1233, tz: 'Europe/London' },
  { code: 'VCS', name: 'London Victoria Coach Station', city: 'London', country: 'UK', kind: 'bus', address: '164 Buckingham Palace Rd, London SW1W 9TP, UK', lat: 51.4926, lng: -0.1490, tz: 'Europe/London' },
  { code: 'ZHB', name: 'Zürich HB (Main Station)', city: 'Zurich', country: 'Switzerland', kind: 'train', address: 'Bahnhofplatz, 8001 Zürich, Switzerland', lat: 47.3779, lng: 8.5402, tz: 'Europe/Zurich', aliases: ['Zurich Hauptbahnhof'] },
  { code: 'GVE', name: 'Genève Cornavin Station', city: 'Geneva', country: 'Switzerland', kind: 'train', address: 'Place de Cornavin, 1201 Genève, Switzerland', lat: 46.2102, lng: 6.1424, tz: 'Europe/Zurich' },
  { code: 'BSB', name: 'Basel SBB', city: 'Basel', country: 'Switzerland', kind: 'train', address: 'Centralbahnstrasse 10, 4051 Basel, Switzerland', lat: 47.5476, lng: 7.5896, tz: 'Europe/Zurich' },
  { code: 'BRN', name: 'Bern Bahnhof', city: 'Bern', country: 'Switzerland', kind: 'train', address: 'Bahnhofplatz 10A, 3011 Bern, Switzerland', lat: 46.9488, lng: 7.4391, tz: 'Europe/Zurich' },
  { code: 'LZ', name: 'Luzern Bahnhof', city: 'Lucerne', country: 'Switzerland', kind: 'train', address: 'Bahnhofplatz 1, 6003 Luzern, Switzerland', lat: 47.0502, lng: 8.3103, tz: 'Europe/Zurich', aliases: ['Lucerne'] },
  { code: 'CHU', name: 'Chur Bahnhof', city: 'Chur', country: 'Switzerland', kind: 'train', address: 'Bahnhofplatz 1, 7000 Chur, Switzerland', lat: 46.8535, lng: 9.5296, tz: 'Europe/Zurich', aliases: ['Chur Station', 'Graubünden'] },
  { code: 'ILZ', name: 'Ilanz / Glion Bahnhof', city: 'Ilanz', country: 'Switzerland', kind: 'train', address: 'Bahnhofstrasse, 7130 Ilanz, Switzerland', lat: 46.7753, lng: 9.2077, tz: 'Europe/Zurich', aliases: ['Ilanz Station', 'Ilanz Bahnhof/Post', 'RhB'] },
  { code: 'VAL-P', name: 'Vals, Post (PostAuto)', city: 'Vals', country: 'Switzerland', kind: 'bus', address: 'Postplatz, 7132 Vals, Switzerland', lat: 46.6189, lng: 9.1806, tz: 'Europe/Zurich', aliases: ['Vals', 'PostBus'] },
  { code: 'VAL-T', name: 'Vals, Therme (PostAuto)', city: 'Vals', country: 'Switzerland', kind: 'bus', address: 'Poststrasse 560, 7132 Vals, Switzerland', lat: 46.6227, lng: 9.1826, tz: 'Europe/Zurich', aliases: ['Vals', '7132 Therme', 'PostBus'] },
  { code: 'SMZ', name: 'St. Moritz Bahnhof', city: 'St. Moritz', country: 'Switzerland', kind: 'train', address: 'Via Serlas 1, 7500 St. Moritz, Switzerland', lat: 46.4981, lng: 9.8459, tz: 'Europe/Zurich', aliases: ['Saint Moritz'] },
  { code: 'ZMT', name: 'Zermatt Bahnhof', city: 'Zermatt', country: 'Switzerland', kind: 'train', address: 'Bahnhofplatz, 3920 Zermatt, Switzerland', lat: 46.0246, lng: 7.7481, tz: 'Europe/Zurich' },
  { code: 'INO', name: 'Interlaken Ost', city: 'Interlaken', country: 'Switzerland', kind: 'train', address: 'Untere Bönigstrasse 5, 3800 Interlaken, Switzerland', lat: 46.6905, lng: 7.8690, tz: 'Europe/Zurich' },
  { code: 'BRG', name: 'Brig Bahnhof', city: 'Brig', country: 'Switzerland', kind: 'train', address: 'Bahnhofplatz 1, 3900 Brig, Switzerland', lat: 46.3193, lng: 7.9881, tz: 'Europe/Zurich' },
  { code: 'LUG', name: 'Lugano Bahnhof', city: 'Lugano', country: 'Switzerland', kind: 'train', address: 'Piazzale della Stazione, 6900 Lugano, Switzerland', lat: 46.0055, lng: 8.9471, tz: 'Europe/Zurich' },
  { code: 'LSN', name: 'Lausanne Gare', city: 'Lausanne', country: 'Switzerland', kind: 'train', address: 'Place de la Gare, 1003 Lausanne, Switzerland', lat: 46.5168, lng: 6.6291, tz: 'Europe/Zurich' },
  { code: 'GDU', name: 'Paris Gare du Nord', city: 'Paris', country: 'France', kind: 'train', address: '18 Rue de Dunkerque, 75010 Paris, France', lat: 48.8809, lng: 2.3553, tz: 'Europe/Paris', aliases: ['Eurostar'] },
  { code: 'PLY', name: 'Paris Gare de Lyon', city: 'Paris', country: 'France', kind: 'train', address: 'Place Louis-Armand, 75012 Paris, France', lat: 48.8443, lng: 2.3744, tz: 'Europe/Paris', aliases: ['TGV'] },
  { code: 'AMS-C', name: 'Amsterdam Centraal', city: 'Amsterdam', country: 'Netherlands', kind: 'train', address: 'Stationsplein, 1012 AB Amsterdam', lat: 52.3791, lng: 4.9003, tz: 'Europe/Amsterdam' },
  { code: 'RMT', name: 'Roma Termini', city: 'Rome', country: 'Italy', kind: 'train', address: 'Piazza dei Cinquecento, 00185 Roma', lat: 41.9009, lng: 12.5020, tz: 'Europe/Rome' },
  { code: 'SMN', name: 'Firenze Santa Maria Novella', city: 'Florence', country: 'Italy', kind: 'train', address: 'Piazza della Stazione, 50123 Firenze', lat: 43.7764, lng: 11.2478, tz: 'Europe/Rome' },
  { code: 'MLC', name: 'Milano Centrale', city: 'Milan', country: 'Italy', kind: 'train', address: 'Piazza Duca d’Aosta 1, 20124 Milano', lat: 45.4859, lng: 9.2043, tz: 'Europe/Rome' },
  { code: 'MAD-A', name: 'Madrid Puerta de Atocha', city: 'Madrid', country: 'Spain', kind: 'train', address: 'Plaza del Emperador Carlos V, 28045 Madrid', lat: 40.4065, lng: -3.6908, tz: 'Europe/Madrid' },
  { code: 'BCN-S', name: 'Barcelona Sants', city: 'Barcelona', country: 'Spain', kind: 'train', address: 'Plaça dels Països Catalans, 08014 Barcelona', lat: 41.3790, lng: 2.1402, tz: 'Europe/Madrid' },
  { code: 'LIS-O', name: 'Lisboa Oriente Station', city: 'Lisbon', country: 'Portugal', kind: 'train', address: 'Av. Dom João II, 1900-233 Lisboa', lat: 38.7678, lng: -9.0992, tz: 'Europe/Lisbon' },
  { code: 'BER-H', name: 'Berlin Hauptbahnhof', city: 'Berlin', country: 'Germany', kind: 'train', address: 'Europaplatz 1, 10557 Berlin, Germany', lat: 52.5251, lng: 13.3694, tz: 'Europe/Berlin' },
  { code: 'MUC-H', name: 'München Hauptbahnhof', city: 'Munich', country: 'Germany', kind: 'train', address: 'Bayerstraße 10A, 80335 München, Germany', lat: 48.1402, lng: 11.5583, tz: 'Europe/Berlin' },

  // Japan Rail & Bus
  { code: 'TYO', name: 'Tokyo Station', city: 'Tokyo', country: 'Japan', kind: 'train', address: '1-9-1 Marunouchi, Chiyoda-ku, Tokyo 100-0005', lat: 35.6812, lng: 139.7671, tz: 'Asia/Tokyo', aliases: ['Shinkansen'] },
  { code: 'SHJ', name: 'Shinjuku Station & Busta Shinjuku', city: 'Tokyo', country: 'Japan', kind: 'bus', address: '5-24-55 Sendagaya, Shibuya-ku, Tokyo', lat: 35.6887, lng: 139.7007, tz: 'Asia/Tokyo' },
  { code: 'KYO', name: 'Kyoto Station', city: 'Kyoto', country: 'Japan', kind: 'train', address: 'Higashishiokoji Kamadonocho, Shimogyo Ward, Kyoto', lat: 34.9858, lng: 135.7588, tz: 'Asia/Tokyo', aliases: ['Shinkansen'] },
  { code: 'OSA', name: 'Shin-Osaka Station', city: 'Osaka', country: 'Japan', kind: 'train', address: '5-16-1 Nishinakajima, Yodogawa Ward, Osaka', lat: 34.7335, lng: 135.5003, tz: 'Asia/Tokyo', aliases: ['Shinkansen'] },

  // North America Rail & Bus
  { code: 'PDX-U', name: 'Portland Union Station', city: 'Portland', country: 'USA', kind: 'train', address: '800 NW 6th Ave, Portland, OR 97209', lat: 45.5290, lng: -122.6766, tz: 'America/Los_Angeles', aliases: ['Amtrak'] },
  { code: 'SEA-K', name: 'Seattle King Street Station', city: 'Seattle', country: 'USA', kind: 'train', address: '303 S Jackson St, Seattle, WA 98104', lat: 47.5984, lng: -122.3299, tz: 'America/Los_Angeles', aliases: ['Amtrak'] },
  { code: 'CHI-U', name: 'Chicago Union Station', city: 'Chicago', country: 'USA', kind: 'train', address: '225 S Canal St, Chicago, IL 60606', lat: 41.8787, lng: -87.6403, tz: 'America/Chicago', aliases: ['Amtrak'] },
  { code: 'MKE-I', name: 'Milwaukee Intermodal Station', city: 'Milwaukee', country: 'USA', kind: 'train', address: '433 W St Paul Ave, Milwaukee, WI 53203', lat: 43.0342, lng: -87.9173, tz: 'America/Chicago', aliases: ['Amtrak', 'Wisconsin'] },
  { code: 'NYP', name: 'New York Penn Station', city: 'New York', country: 'USA', kind: 'train', address: '234 W 31st St, New York, NY 10001', lat: 40.7506, lng: -73.9935, tz: 'America/New_York', aliases: ['Amtrak', 'NYC'] },
  { code: 'PABT', name: 'Port Authority Bus Terminal', city: 'New York', country: 'USA', kind: 'bus', address: '625 8th Ave, New York, NY 10018', lat: 40.7569, lng: -73.9903, tz: 'America/New_York', aliases: ['NYC'] },
  { code: 'WAS-U', name: 'Washington Union Station', city: 'Washington, D.C.', country: 'USA', kind: 'train', address: '50 Massachusetts Ave NE, Washington, DC 20002', lat: 38.8971, lng: -77.0064, tz: 'America/New_York', aliases: ['Amtrak', 'DC'] },
  { code: 'BOS-S', name: 'Boston South Station', city: 'Boston', country: 'USA', kind: 'train', address: '700 Atlantic Ave, Boston, MA 02110', lat: 42.3519, lng: -71.0552, tz: 'America/New_York', aliases: ['Amtrak'] },
  { code: 'LAX-U', name: 'Los Angeles Union Station', city: 'Los Angeles', country: 'USA', kind: 'train', address: '800 N Alameda St, Los Angeles, CA 90012', lat: 34.0562, lng: -118.2365, tz: 'America/Los_Angeles', aliases: ['Amtrak'] },
];

export function searchTransitHubs(
  query: string,
  category: ItemCategory
): TransitHub[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];

  const pool =
    category === 'flight'
      ? AIRPORTS
      : category === 'train'
        ? RAIL_AND_BUS_HUBS.filter((h) => h.kind === 'train' || h.kind === 'bus')
        : category === 'bus' || category === 'car'
          ? [...RAIL_AND_BUS_HUBS, ...AIRPORTS]
          : [];

  const scored: Array<{ hub: TransitHub; score: number }> = [];

  for (const hub of pool) {
    const code = (hub.code || '').toLowerCase();
    const city = hub.city.toLowerCase();
    const name = hub.name.toLowerCase();
    const country = hub.country.toLowerCase();
    const aliases = (hub.aliases || []).map((a) => a.toLowerCase());

    let score = 0;
    if (code && code === q) score = 100;
    else if (code && code.startsWith(q)) score = 85;
    else if (city === q) score = 80;
    else if (city.startsWith(q)) score = 70;
    else if (name.startsWith(q)) score = 60;
    else if (aliases.some((a) => a === q || a.startsWith(q))) score = 55;
    else if (
      name.includes(q) ||
      city.includes(q) ||
      country.includes(q) ||
      aliases.some((a) => a.includes(q))
    ) {
      score = 40;
    }

    if (score > 0) {
      if (category === 'bus' && hub.kind === 'bus') score += 15;
      if (category === 'train' && hub.kind === 'train') score += 10;
      scored.push({ hub, score });
    }
  }

  scored.sort((a, b) => b.score - a.score || a.hub.name.localeCompare(b.hub.name));
  return scored.slice(0, 7).map((s) => s.hub);
}

export function findAirportByCode(code: string): TransitHub | undefined {
  const clean = code.trim().toUpperCase();
  return AIRPORTS.find((a) => a.code === clean);
}

export function formatHubDisplay(hub: TransitHub): string {
  return hub.code && hub.kind === 'airport'
    ? `${hub.name} (${hub.code})`
    : hub.name;
}

function matchHubFromText(text?: string, preferAirport = true): TransitHub | undefined {
  if (!text) return undefined;
  const trimmed = text.trim();
  const parenCode = trimmed.match(/\(\s*([A-Z]{3})\s*\)/);
  if (parenCode?.[1]) {
    const hit = findAirportByCode(parenCode[1]);
    if (hit) return hit;
  }
  const exactCode = trimmed.match(/^([A-Z]{3})$/);
  if (exactCode?.[1]) {
    const hit = findAirportByCode(exactCode[1]);
    if (hit) return hit;
  }
  const lower = trimmed.toLowerCase();
  const pool = preferAirport ? [...AIRPORTS, ...RAIL_AND_BUS_HUBS] : [...RAIL_AND_BUS_HUBS, ...AIRPORTS];
  return pool.find(
    (h) =>
      lower.includes(h.name.toLowerCase()) ||
      (h.code && new RegExp(`\\b${h.code}\\b`, 'i').test(trimmed))
  );
}

export function resolveItemTransitTimezones(item: ItineraryItem): {
  depTz?: string;
  arrTz?: string;
} {
  if (item.category !== 'flight' && item.category !== 'train') return {};
  const preferAirport = item.category === 'flight';

  let depHub =
    matchHubFromText(item.location?.name, preferAirport) ||
    matchHubFromText(item.location?.address, preferAirport);
  let arrHub =
    matchHubFromText(item.arrivalLocation?.name, preferAirport) ||
    matchHubFromText(item.arrivalLocation?.address, preferAirport);

  // Fallback: extract from "PDX → ORD" title
  if ((!depHub || !arrHub) && item.title) {
    const route = item.title.match(/\b([A-Z]{3})\s*(?:→|->|to)\s*([A-Z]{3})\b/);
    if (route) {
      if (!depHub) depHub = findAirportByCode(route[1]);
      if (!arrHub) arrHub = findAirportByCode(route[2]);
    }
  }

  return {
    depTz: depHub?.tz,
    arrTz: arrHub?.tz,
  };
}

const REGION_TIMEZONES: Array<{ keywords: string[]; tz: string; label: string }> = [
  { keywords: ['london', 'england', 'scotland', 'edinburgh', 'uk', 'united kingdom', 'britain'], tz: 'Europe/London', label: 'London' },
  { keywords: ['zurich', 'zürich', 'geneva', 'basel', 'vals', 'switzerland', 'swiss', 'alps'], tz: 'Europe/Zurich', label: 'Zurich' },
  { keywords: ['paris', 'lyon', 'nice', 'marseille', 'france'], tz: 'Europe/Paris', label: 'Paris' },
  { keywords: ['rome', 'milan', 'venice', 'florence', 'naples', 'amalfi', 'italy'], tz: 'Europe/Rome', label: 'Italy' },
  { keywords: ['madrid', 'barcelona', 'seville', 'spain'], tz: 'Europe/Madrid', label: 'Spain' },
  { keywords: ['lisbon', 'porto', 'portugal'], tz: 'Europe/Lisbon', label: 'Lisbon' },
  { keywords: ['amsterdam', 'rotterdam', 'netherlands'], tz: 'Europe/Amsterdam', label: 'Amsterdam' },
  { keywords: ['berlin', 'munich', 'frankfurt', 'hamburg', 'germany'], tz: 'Europe/Berlin', label: 'Germany' },
  { keywords: ['vienna', 'salzburg', 'austria'], tz: 'Europe/Vienna', label: 'Vienna' },
  { keywords: ['prague', 'czech'], tz: 'Europe/Prague', label: 'Prague' },
  { keywords: ['copenhagen', 'denmark'], tz: 'Europe/Copenhagen', label: 'Copenhagen' },
  { keywords: ['stockholm', 'sweden'], tz: 'Europe/Stockholm', label: 'Stockholm' },
  { keywords: ['oslo', 'norway'], tz: 'Europe/Oslo', label: 'Oslo' },
  { keywords: ['reykjavik', 'iceland'], tz: 'Atlantic/Reykjavik', label: 'Iceland' },
  { keywords: ['dublin', 'ireland'], tz: 'Europe/Dublin', label: 'Dublin' },
  { keywords: ['athens', 'santorini', 'greece'], tz: 'Europe/Athens', label: 'Athens' },
  { keywords: ['istanbul', 'turkey'], tz: 'Europe/Istanbul', label: 'Istanbul' },
  { keywords: ['tokyo', 'kyoto', 'osaka', 'hakone', 'japan'], tz: 'Asia/Tokyo', label: 'Tokyo' },
  { keywords: ['seoul', 'busan', 'korea'], tz: 'Asia/Seoul', label: 'Seoul' },
  { keywords: ['hong kong'], tz: 'Asia/Hong_Kong', label: 'Hong Kong' },
  { keywords: ['taipei', 'taiwan'], tz: 'Asia/Taipei', label: 'Taipei' },
  { keywords: ['singapore'], tz: 'Asia/Singapore', label: 'Singapore' },
  { keywords: ['bangkok', 'chiang mai', 'phuket', 'thailand'], tz: 'Asia/Bangkok', label: 'Bangkok' },
  { keywords: ['dubai', 'abu dhabi', 'uae'], tz: 'Asia/Dubai', label: 'Dubai' },
  { keywords: ['sydney', 'melbourne', 'australia'], tz: 'Australia/Sydney', label: 'Sydney' },
  { keywords: ['auckland', 'queenstown', 'new zealand'], tz: 'Pacific/Auckland', label: 'Auckland' },
  { keywords: ['honolulu', 'maui', 'kauai', 'oahu', 'hawaii'], tz: 'Pacific/Honolulu', label: 'Hawaii' },
  { keywords: ['anchorage', 'alaska'], tz: 'America/Anchorage', label: 'Alaska' },
  { keywords: ['new york', 'nyc', 'brooklyn', 'manhattan', 'boston', 'miami', 'orlando', 'atlanta', 'washington', 'philadelphia', 'charlotte', 'toronto', 'montreal'], tz: 'America/New_York', label: 'Eastern' },
  { keywords: ['chicago', 'wisconsin', 'milwaukee', 'madison', 'minneapolis', 'dallas', 'austin', 'houston', 'nashville', 'new orleans', 'st. louis'], tz: 'America/Chicago', label: 'Central' },
  { keywords: ['denver', 'colorado', 'salt lake', 'utah', 'boise', 'calgary', 'montana', 'wyoming'], tz: 'America/Denver', label: 'Mountain' },
  { keywords: ['phoenix', 'scottsdale', 'sedona', 'arizona'], tz: 'America/Phoenix', label: 'Arizona' },
  { keywords: ['portland', 'seattle', 'san francisco', 'los angeles', 'san diego', 'las vegas', 'vancouver', 'california', 'oregon'], tz: 'America/Los_Angeles', label: 'Pacific' },
  { keywords: ['mexico city', 'cdmx', 'oaxaca'], tz: 'America/Mexico_City', label: 'Mexico City' },
  { keywords: ['cancun', 'cancún', 'tulum'], tz: 'America/Cancun', label: 'Cancún' },
];

export function resolveTripDestinationTimezone(trip: Trip): {
  tz: string;
  placeLabel: string;
} | null {
  const candidates = [trip.destination, trip.title].filter(Boolean);

  for (const raw of candidates) {
    const lower = raw.toLowerCase();
    // Pick the earliest matching destination mention in the string (e.g. "London & Zurich" → London)
    let bestMatch: { pos: number; tz: string; label: string } | null = null;
    for (const entry of REGION_TIMEZONES) {
      for (const kw of entry.keywords) {
        const re = new RegExp(`\\b${kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
        const m = re.exec(lower);
        if (m && (bestMatch === null || m.index < bestMatch.pos)) {
          bestMatch = { pos: m.index, tz: entry.tz, label: entry.label };
        }
      }
    }
    if (bestMatch) {
      return { tz: bestMatch.tz, placeLabel: bestMatch.label };
    }

    // Fallback to airport/rail hub city names
    const hub = [...AIRPORTS, ...RAIL_AND_BUS_HUBS].find(
      (h) => h.tz && (lower.includes(h.city.toLowerCase()) || lower.includes(h.country.toLowerCase()))
    );
    if (hub?.tz) {
      return { tz: hub.tz, placeLabel: hub.city };
    }
  }

  // Fallback: inspect the arrival hub of the trip's first outbound flight/train
  for (const item of trip.items) {
    if (item.category === 'flight' || item.category === 'train') {
      const arrHub =
        matchHubFromText(item.arrivalLocation?.name, item.category === 'flight') ||
        matchHubFromText(item.arrivalLocation?.address, item.category === 'flight');
      if (arrHub?.tz) {
        return { tz: arrHub.tz, placeLabel: arrHub.city };
      }
      const route = item.title.match(/\b[A-Z]{3}\s*(?:→|->|to)\s*([A-Z]{3})\b/);
      if (route?.[1]) {
        const hit = findAirportByCode(route[1]);
        if (hit?.tz) return { tz: hit.tz, placeLabel: hit.city };
      }
    }
  }

  // Fallback: inspect hotel / stay addresses
  for (const item of trip.items) {
    const addr = `${item.location?.name || ''} ${item.location?.address || ''}`.toLowerCase();
    if (!addr.trim()) continue;
    for (const entry of REGION_TIMEZONES) {
      if (entry.keywords.some((kw) => new RegExp(`\\b${kw}\\b`, 'i').test(addr))) {
        return { tz: entry.tz, placeLabel: entry.label };
      }
    }
  }

  return null;
}
