# ChalkNorris für den Echtbetrieb (PHP 8.2 + Apache). Aufbau siehe docs/installation.md, Abschnitt Docker.
# Das Programm liegt im Volume /var/www/html (wird beim ersten Start aus dem Image befüllt), damit Konfiguration,
# Uploads und Online-Updates (Administration → Updates) einen Neustart des Containers überstehen.
FROM php:8.2-apache

ARG http_proxy
ARG https_proxy
RUN apt-get update \
 && apt-get install -y --no-install-recommends libzip-dev libpng-dev libjpeg62-turbo-dev libwebp-dev libfreetype6-dev \
 && docker-php-ext-configure gd --with-jpeg --with-webp --with-freetype \
 && docker-php-ext-install pdo_mysql gd zip opcache \
 && a2enmod rewrite headers remoteip \
 && rm -rf /var/lib/apt/lists/*

RUN sed -ri 's!/var/www/html!/var/www/html/public!g' /etc/apache2/sites-available/000-default.conf
COPY docker/apache.conf /etc/apache2/conf-enabled/chalknorris.conf
COPY docker/production/remoteip.conf /etc/apache2/conf-enabled/remoteip.conf
COPY docker/production/php.ini /usr/local/etc/php/conf.d/chalknorris.ini
COPY docker/mpm_prefork.conf /etc/apache2/mods-available/mpm_prefork.conf

WORKDIR /var/www/html
COPY --chown=www-data:www-data . /var/www/html
RUN rm -rf docker tests tools build .github docker-compose.yml compose.production.yml \
 && mkdir -p storage config && chown -R www-data:www-data /var/www/html

HEALTHCHECK --interval=30s --timeout=5s --retries=3 CMD php -r 'exit(@file_get_contents("http://localhost/login") === false ? 1 : 0);'
