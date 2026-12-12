<script setup lang="ts">
const route = useRoute()
const config = useRuntimeConfig()
const siteUrl = String(config.public.siteUrl || 'https://cga.bydeka.net').replace(/\/$/, '')
const canonicalUrl = computed(() => new URL(route.path, siteUrl).toString())
const defaultImage = new URL('/logo.jpg', siteUrl).toString()

useHead({
  link: [{ rel: 'canonical', href: canonicalUrl }],
})

useSeoMeta({
  ogSiteName: 'Communauté les Gagneurs d’Âmes',
  ogType: 'website',
  ogLocale: 'fr_FR',
  ogUrl: canonicalUrl,
  ogImage: defaultImage,
  twitterCard: 'summary_large_image',
})
</script>

<template>
  <NuxtLayout>
    <NuxtPage />
  </NuxtLayout>
</template>
