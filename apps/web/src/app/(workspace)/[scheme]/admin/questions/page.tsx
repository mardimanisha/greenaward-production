import { QuestionBankPage } from '@/features/admin/QuestionBankPage';
import { schemeOf, type SchemeParams } from '../../scheme-param';

export const metadata = { title: 'Question bank' };

export default async function Page({ params }: { params: SchemeParams }) {
  const scheme = await schemeOf(params);
  return <QuestionBankPage scheme={scheme} />;
}
