FROM alpine:3.20
RUN apk add --no-cache ca-certificates tzdata
WORKDIR /pb_data
COPY .pb-rootfs/usr/local/bin/pocketbase /usr/local/bin/pocketbase
COPY .pb-rootfs/pb_data/ /pb_data/
EXPOSE 8090
ENTRYPOINT ["pocketbase"]
CMD ["serve", "--http=0.0.0.0:8090", "--dir=/pb_data"]
