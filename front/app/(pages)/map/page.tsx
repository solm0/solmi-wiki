import { Metadata } from "next";
import MapScreen from "@/app/component/map/MapScreen";
import { loadPublicPlaces } from "@/app/lib/public-data";

export const metadata: Metadata = {
  title: "Map",
  description: "세계지도",
};

export default async function MapPage() {
  const places = loadPublicPlaces();

  return (
    <MapScreen allPlaces={places} />
  )
}
