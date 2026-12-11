import type { ImageMetadata } from 'astro';
import appBeijing from '../assets/imgs/app-beijing.png';
import appGuangzhou from '../assets/imgs/app-guangzhou.png';
import appShanghai from '../assets/imgs/app-shanghai.png';
import mapBeijing from '../assets/imgs/BeijingBeijing@4x.png';
import mapShanghaiNanjing from '../assets/imgs/ShanghaiNanjing@4x.png';
import mapShenzhenGuangzhou from '../assets/imgs/ShenzhenGuangzhou@4x.png';

interface FlightRoutePoint {
  x: number;
  y: number;
  label: string;
}

export interface HomeFlightRouteData {
  title: string;
  routeMap: ImageMetadata;
  appPreview: ImageMetadata;
  origin: FlightRoutePoint;
  destination: FlightRoutePoint;
  minutes: number;
  distanceKm: number;
}

const beijingFlightRoute: HomeFlightRouteData = {
  title: '北京大兴机场至中关村示范航线',
  routeMap: mapBeijing,
  appPreview: appBeijing,
  origin: { x: 1588, y: 1580, label: '大兴机场 Vertiport' },
  destination: { x: 1986, y: 1152, label: '中关村核心起降点' },
  minutes: 15,
  distanceKm: 48,
};

export const mobilePhoneReferenceY =
  (beijingFlightRoute.origin.y + beijingFlightRoute.destination.y) / (2 * beijingFlightRoute.routeMap.height);

export const homeFlightRoutes: HomeFlightRouteData[] = [
  {
    title: '上海至南京示范航线',
    routeMap: mapShanghaiNanjing,
    appPreview: appShanghai,
    origin: { x: 2488, y: 1380, label: '上海虹桥起降点' },
    destination: { x: 1420, y: 1214, label: '南京河西新城起降点' },
    minutes: 55,
    distanceKm: 285,
  },
  beijingFlightRoute,
  {
    title: '深圳前海至广州珠江新城示范航线',
    routeMap: mapShenzhenGuangzhou,
    appPreview: appGuangzhou,
    origin: { x: 2208, y: 1468, label: '深圳前海起降点' },
    destination: { x: 1470, y: 1176, label: '广州珠江新城起降点' },
    minutes: 20,
    distanceKm: 75,
  },
];
