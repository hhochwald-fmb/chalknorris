# Lokale Entwicklungsumgebung für ChalkNorris (PHP 8.2 + Apache)
FROM php:8.2-apache

# Docker Desktop leitet ausgehende Verbindungen ggf. über einen Proxy (Build-Arg, leer = kein Proxy)
ARG http_proxy
ARG https_proxy
RUN apt-get update \
 && apt-get install -y --no-install-recommends libzip-dev libpng-dev libjpeg62-turbo-dev libwebp-dev libfreetype6-dev unzip git \
 && docker-php-ext-configure gd --with-jpeg --with-webp --with-freetype \
 && docker-php-ext-install pdo_mysql gd zip \
 && a2enmod rewrite headers \
 && rm -rf /var/lib/apt/lists/*

COPY --from=composer:2 /usr/bin/composer /usr/bin/composer

# Webroot ist /public, alles andere liegt außerhalb
RUN sed -ri 's!/var/www/html!/var/www/html/public!g' /etc/apache2/sites-available/000-default.conf
COPY docker/apache.conf /etc/apache2/conf-enabled/chalknorris.conf
COPY docker/php.ini /usr/local/etc/php/conf.d/chalknorris.ini
COPY docker/mpm_prefork.conf /etc/apache2/mods-available/mpm_prefork.conf

WORKDIR /var/www/html
