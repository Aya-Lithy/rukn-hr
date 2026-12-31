import { notFound } from 'next/navigation';

/** Any address that no page answers to. It ends in our own "not found" page, in the language of the visitor. */
export default function Page() {
  notFound();
}
