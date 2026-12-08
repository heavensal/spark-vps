import guiltySpark from '@/assets/images/guilty-spark-16bit.png';

export function SparkAvatar() {
  return <div aria-hidden="true" className="relative flex size-28 items-center justify-center rounded-full border border-spark/35 bg-panel/80 p-3 shadow-[inset_0_0_40px_#80d5ff18] sm:size-36">
    <img src={guiltySpark} alt="" width={160} height={160} className="size-24 object-contain drop-shadow-[0_0_24px_#80d5ff55] sm:size-28" decoding="async" />
  </div>;
}
