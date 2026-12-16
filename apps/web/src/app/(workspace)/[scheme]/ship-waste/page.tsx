import { ShipWastePage } from '@/features/ship-waste/ShipWastePage';
import { schemeOf, type SchemeParams } from '../scheme-param';

export const metadata = { title: 'Ship waste module' };

export default async function Page({ params }: { params: SchemeParams }) {
  const scheme = await schemeOf(params);
  return <ShipWastePage scheme={scheme} />;
}
